package kv

import (
	"math/rand"
	"testing"
)

func TestPagedBlockMath(t *testing.T) {
	p := NewPaged(10, 16)
	if err := p.Allocate(1, 33); err != nil { // 3 blocks: 16+16+1
		t.Fatal(err)
	}
	if p.FreeBlocks() != 7 {
		t.Fatalf("free=%d", p.FreeBlocks())
	}
	s := p.Stats()
	if s.TokensStored != 33 || s.SlotsUsed != 48 {
		t.Fatalf("%+v", s)
	}
	// 15 more appends fill the last block with no new allocation; the 16th needs a block.
	for i := 0; i < 15; i++ {
		p.Append(1)
	}
	if p.FreeBlocks() != 7 {
		t.Fatal("should not have allocated yet")
	}
	p.Append(1)
	if p.FreeBlocks() != 6 {
		t.Fatal("expected a new block")
	}
	p.Free(1)
	if p.FreeBlocks() != 10 {
		t.Fatal("leak")
	}
}

func TestPagedWasteBound(t *testing.T) {
	// Internal waste per sequence is < one block, whatever the length.
	p := NewPaged(10000, 16)
	r := rand.New(rand.NewSource(1))
	for i := 0; i < 200; i++ {
		p.Allocate(i, 1+r.Intn(1500))
	}
	if w := p.Stats().InternalWaste(); w > 0.05 {
		t.Fatalf("waste %.3f too high for 16-token blocks", w)
	}
}

func TestForkCopyOnWrite(t *testing.T) {
	p := NewPaged(10, 4)
	p.Allocate(1, 6) // blocks: [4][2]
	before := p.FreeBlocks()
	p.Fork(1, 2)
	if p.FreeBlocks() != before {
		t.Fatal("fork must not allocate")
	}
	if p.Stats().TokensStored != 6 {
		t.Fatal("shared blocks must be counted once")
	}
	p.Append(2) // shared partial block -> copy
	if p.FreeBlocks() != before-1 {
		t.Fatalf("expected one COW block, free=%d", p.FreeBlocks())
	}
	a, b := p.BlockTable(1), p.BlockTable(2)
	if a[0] != b[0] || a[1] == b[1] {
		t.Fatalf("first block shared, second split: %v %v", a, b)
	}
	p.Free(1)
	p.Free(2)
	if p.FreeBlocks() != 10 {
		t.Fatal("leak after fork/free")
	}
}

func TestAllocateAllOrNothing(t *testing.T) {
	p := NewPaged(2, 16)
	if p.Allocate(1, 100) != ErrNoSpace || p.FreeBlocks() != 2 {
		t.Fatal("failed allocate must not leak partial blocks")
	}
}

func TestContigExternalFragmentation(t *testing.T) {
	c := NewContig(1000)
	for i := 0; i < 10; i++ {
		if err := c.Allocate(i, 100, 10); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 10; i += 2 { // free every other one
		c.Free(i)
	}
	if c.FreeSlots() != 500 || c.LargestHole() != 100 {
		t.Fatalf("free=%d hole=%d", c.FreeSlots(), c.LargestHole())
	}
	if c.Allocate(99, 150, 1) != ErrNoSpace {
		t.Fatal("500 free slots but no 150-slot hole: must fail")
	}
}
