// Package exercise is the reference solution. Try the exercise first.
package exercise

import "errors"

var ErrNoSpace = errors.New("out of blocks")

type seq struct{ blocks []int }

type Allocator struct {
	bs        int
	free      []int
	ref, fill []int
	seqs      map[int]*seq
}

func New(total, bs int) *Allocator {
	a := &Allocator{bs: bs, ref: make([]int, total), fill: make([]int, total), seqs: map[int]*seq{}}
	for i := total - 1; i >= 0; i-- {
		a.free = append(a.free, i)
	}
	return a
}

func (a *Allocator) get() (int, error) {
	if len(a.free) == 0 {
		return 0, ErrNoSpace
	}
	b := a.free[len(a.free)-1]
	a.free = a.free[:len(a.free)-1]
	a.ref[b], a.fill[b] = 1, 0
	return b, nil
}

func (a *Allocator) put(b int) {
	if a.ref[b]--; a.ref[b] == 0 {
		a.free = append(a.free, b)
	}
}

func (a *Allocator) Allocate(id, tokens int) error {
	if _, ok := a.seqs[id]; ok {
		return errors.New("exists")
	}
	need := (tokens + a.bs - 1) / a.bs
	if need > len(a.free) {
		return ErrNoSpace
	}
	s := &seq{}
	for left := tokens; left > 0; left -= a.bs {
		b, _ := a.get()
		a.fill[b] = min(left, a.bs)
		s.blocks = append(s.blocks, b)
	}
	a.seqs[id] = s
	return nil
}

func (a *Allocator) Append(id int) error {
	s, ok := a.seqs[id]
	if !ok {
		return errors.New("no seq")
	}
	if n := len(s.blocks); n == 0 || a.fill[s.blocks[n-1]] == a.bs {
		b, err := a.get()
		if err != nil {
			return err
		}
		s.blocks = append(s.blocks, b)
	} else if last := s.blocks[n-1]; a.ref[last] > 1 { // copy-on-write
		nb, err := a.get()
		if err != nil {
			return err
		}
		a.fill[nb] = a.fill[last]
		a.put(last)
		s.blocks[n-1] = nb
	}
	a.fill[s.blocks[len(s.blocks)-1]]++
	return nil
}

func (a *Allocator) Fork(parent, child int) error {
	p, ok := a.seqs[parent]
	if !ok {
		return errors.New("no seq")
	}
	if _, ok := a.seqs[child]; ok {
		return errors.New("exists")
	}
	for _, b := range p.blocks {
		a.ref[b]++
	}
	a.seqs[child] = &seq{blocks: append([]int(nil), p.blocks...)}
	return nil
}

func (a *Allocator) Free(id int) {
	if s, ok := a.seqs[id]; ok {
		for _, b := range s.blocks {
			a.put(b)
		}
		delete(a.seqs, id)
	}
}

func (a *Allocator) FreeBlocks() int          { return len(a.free) }
func (a *Allocator) BlockTableLen(id int) int { return len(a.seqs[id].blocks) }
