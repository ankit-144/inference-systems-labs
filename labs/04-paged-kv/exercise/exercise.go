// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=04
package exercise

import "errors"

var ErrNoSpace = errors.New("out of blocks")

// Allocator is your paged KV allocator. It must behave like inferencelabs/pkg/kv.Paged for
// Allocate/Append/Fork/Free (all-or-nothing Allocate, copy-on-write on Append to a shared partial block,
// ref-counted blocks returned to the free list when the last owner frees them).
type Allocator struct {
	// TODO: your fields.
}

func New(totalBlocks, blockSize int) *Allocator { return &Allocator{} }

func (a *Allocator) Allocate(id, tokens int) error { return ErrNoSpace } // TODO
func (a *Allocator) Append(id int) error           { return ErrNoSpace } // TODO
func (a *Allocator) Fork(parent, child int) error  { return ErrNoSpace } // TODO
func (a *Allocator) Free(id int)                   {}                    // TODO
func (a *Allocator) FreeBlocks() int               { return 0 }          // TODO
func (a *Allocator) BlockTableLen(id int) int      { return 0 }          // TODO
