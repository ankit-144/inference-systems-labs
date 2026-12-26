// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=05
package exercise

// Tree is your radix tree over token sequences (no eviction needed for the exercise).
// Insert(tokens) stores a sequence, sharing existing prefixes (split an edge when a new sequence diverges
// in the middle of it) and returns how many NEW tokens were stored.
// Match(tokens) returns the length of the longest cached prefix of tokens.
// Size() is the number of distinct tokens stored.
type Tree struct {
	// TODO: your fields.
}

func New() *Tree { return &Tree{} }

func (t *Tree) Insert(tokens []int) int { return 0 } // TODO
func (t *Tree) Match(tokens []int) int  { return 0 } // TODO
func (t *Tree) Size() int               { return 0 } // TODO
