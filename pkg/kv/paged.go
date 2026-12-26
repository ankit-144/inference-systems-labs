// Package kv has two KV-cache memory managers: Paged (fixed-size blocks, a per-sequence block table, ref
// counts and copy-on-write, as in PagedAttention) and Contig (one contiguous region per sequence, as in
// pre-vLLM systems). Chapter 4 measures the difference.
package kv

import (
	"errors"
	"fmt"
	"sort"
)

var ErrNoSpace = errors.New("kv: out of blocks")

type seq struct {
	blocks []int
	tokens int
}

// Paged is a block allocator. Physical memory is Total blocks of BlockSize token slots.
type Paged struct {
	BlockSize, Total int
	free             []int
	ref, fill        []int // per physical block: owners, filled token slots
	seqs             map[int]*seq
}

func NewPaged(total, blockSize int) *Paged {
	p := &Paged{BlockSize: blockSize, Total: total, ref: make([]int, total), fill: make([]int, total), seqs: map[int]*seq{}}
	for i := total - 1; i >= 0; i-- {
		p.free = append(p.free, i)
	}
	return p
}

func (p *Paged) alloc() (int, error) {
	if len(p.free) == 0 {
		return 0, ErrNoSpace
	}
	b := p.free[len(p.free)-1]
	p.free = p.free[:len(p.free)-1]
	p.ref[b], p.fill[b] = 1, 0
	return b, nil
}

func (p *Paged) release(b int) {
	p.ref[b]--
	if p.ref[b] == 0 {
		p.fill[b] = 0
		p.free = append(p.free, b)
	}
}

// Allocate creates a sequence holding `tokens` tokens (the prompt). All-or-nothing.
func (p *Paged) Allocate(id, tokens int) error {
	if _, ok := p.seqs[id]; ok {
		return fmt.Errorf("kv: seq %d exists", id)
	}
	need := (tokens + p.BlockSize - 1) / p.BlockSize
	if need > len(p.free) {
		return ErrNoSpace
	}
	s := &seq{tokens: tokens}
	left := tokens
	for i := 0; i < need; i++ {
		b, _ := p.alloc()
		f := min(left, p.BlockSize)
		p.fill[b] = f
		left -= f
		s.blocks = append(s.blocks, b)
	}
	p.seqs[id] = s
	return nil
}

// Append adds one generated token to the sequence, taking a new block when the last is full and doing
// copy-on-write when the last block is shared with a forked sibling.
func (p *Paged) Append(id int) error {
	s, ok := p.seqs[id]
	if !ok {
		return fmt.Errorf("kv: no seq %d", id)
	}
	if len(s.blocks) == 0 || p.fill[s.blocks[len(s.blocks)-1]] == p.BlockSize {
		b, err := p.alloc()
		if err != nil {
			return err
		}
		s.blocks = append(s.blocks, b)
	} else if last := s.blocks[len(s.blocks)-1]; p.ref[last] > 1 {
		nb, err := p.alloc() // copy-on-write: duplicate the shared partial block
		if err != nil {
			return err
		}
		p.fill[nb] = p.fill[last]
		p.release(last)
		s.blocks[len(s.blocks)-1] = nb
	}
	p.fill[s.blocks[len(s.blocks)-1]]++
	s.tokens++
	return nil
}

// Fork makes child share every block of parent (beam search, parallel sampling, shared prefix). No copy
// happens until one of them writes to a shared partial block.
func (p *Paged) Fork(parent, child int) error {
	s, ok := p.seqs[parent]
	if !ok {
		return fmt.Errorf("kv: no seq %d", parent)
	}
	if _, ok := p.seqs[child]; ok {
		return fmt.Errorf("kv: seq %d exists", child)
	}
	c := &seq{tokens: s.tokens, blocks: append([]int(nil), s.blocks...)}
	for _, b := range c.blocks {
		p.ref[b]++
	}
	p.seqs[child] = c
	return nil
}

func (p *Paged) Free(id int) {
	if s, ok := p.seqs[id]; ok {
		for _, b := range s.blocks {
			p.release(b)
		}
		delete(p.seqs, id)
	}
}

// BlockTable returns a copy of the sequence's logical->physical mapping.
func (p *Paged) BlockTable(id int) []int { return append([]int(nil), p.seqs[id].blocks...) }

func (p *Paged) FreeBlocks() int { return len(p.free) }
func (p *Paged) Seqs() int       { return len(p.seqs) }

// Stats counts PHYSICAL memory: a shared block is counted once.
func (p *Paged) Stats() Stats {
	used, stored := 0, 0
	for b := 0; b < p.Total; b++ {
		if p.ref[b] > 0 {
			used++
			stored += p.fill[b]
		}
	}
	return Stats{SlotsTotal: p.Total * p.BlockSize, SlotsUsed: used * p.BlockSize, TokensStored: stored}
}

// Stats summarises a memory manager. Slots are token-sized units of KV memory.
type Stats struct {
	SlotsTotal   int // capacity
	SlotsUsed    int // reserved/allocated (not available to anyone else)
	TokensStored int // slots that hold a real token
}

// InternalWaste is the fraction of allocated slots holding nothing: reserved-but-unused memory.
func (s Stats) InternalWaste() float64 {
	if s.SlotsUsed == 0 {
		return 0
	}
	return 1 - float64(s.TokensStored)/float64(s.SlotsUsed)
}

// Utilization is the fraction of TOTAL memory holding real tokens: the number that decides batch size.
func (s Stats) Utilization() float64 { return float64(s.TokensStored) / float64(s.SlotsTotal) }

// ---- contiguous (pre-paging) manager ----

type region struct{ start, size, tokens int }

// Contig gives each sequence one contiguous region sized up front (usually the model's max length,
// because the output length is unknown). First-fit. Free space can fragment into unusable holes.
type Contig struct {
	Cap  int
	regs map[int]*region
}

func NewContig(capacity int) *Contig { return &Contig{Cap: capacity, regs: map[int]*region{}} }

func (c *Contig) holes() [][2]int { // [start,size] sorted
	rs := make([]*region, 0, len(c.regs))
	for _, r := range c.regs {
		rs = append(rs, r)
	}
	sort.Slice(rs, func(i, j int) bool { return rs[i].start < rs[j].start })
	var h [][2]int
	pos := 0
	for _, r := range rs {
		if r.start > pos {
			h = append(h, [2]int{pos, r.start - pos})
		}
		pos = r.start + r.size
	}
	if pos < c.Cap {
		h = append(h, [2]int{pos, c.Cap - pos})
	}
	return h
}

// Allocate reserves `reserve` contiguous slots for a sequence currently holding `tokens`.
func (c *Contig) Allocate(id, reserve, tokens int) error {
	for _, h := range c.holes() {
		if h[1] >= reserve {
			c.regs[id] = &region{start: h[0], size: reserve, tokens: tokens}
			return nil
		}
	}
	return ErrNoSpace
}

func (c *Contig) Free(id int) { delete(c.regs, id) }

// SetTokens records the real fill of a sequence (it grows as it decodes).
func (c *Contig) SetTokens(id, tokens int) { c.regs[id].tokens = tokens }

func (c *Contig) Seqs() int { return len(c.regs) }

func (c *Contig) Stats() Stats {
	used, stored := 0, 0
	for _, r := range c.regs {
		used += r.size
		stored += r.tokens
	}
	return Stats{SlotsTotal: c.Cap, SlotsUsed: used, TokensStored: stored}
}

// LargestHole and FreeSlots give external fragmentation: free memory that exists but cannot serve a
// request because it is split into pieces.
func (c *Contig) LargestHole() int {
	m := 0
	for _, h := range c.holes() {
		m = max(m, h[1])
	}
	return m
}
func (c *Contig) FreeSlots() int { return c.Cap - c.Stats().SlotsUsed }
