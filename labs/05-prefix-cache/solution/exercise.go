// Package exercise is the reference solution. Try the exercise first.
package exercise

type node struct {
	edge []int
	kids map[int]*node
}

type Tree struct {
	root *node
	size int
}

func New() *Tree { return &Tree{root: &node{kids: map[int]*node{}}} }

func lcp(a, b []int) int {
	i := 0
	for i < len(a) && i < len(b) && a[i] == b[i] {
		i++
	}
	return i
}

func (t *Tree) Insert(tokens []int) int {
	n, i, added := t.root, 0, 0
	for i < len(tokens) {
		c, ok := n.kids[tokens[i]]
		if !ok {
			n.kids[tokens[i]] = &node{edge: append([]int(nil), tokens[i:]...), kids: map[int]*node{}}
			added = len(tokens) - i
			break
		}
		k := lcp(c.edge, tokens[i:])
		if k < len(c.edge) { // split c after k tokens
			rest := &node{edge: c.edge[k:], kids: c.kids}
			c.edge, c.kids = c.edge[:k:k], map[int]*node{rest.edge[0]: rest}
		}
		i += k
		n = c
	}
	t.size += added
	return added
}

func (t *Tree) Match(tokens []int) int {
	n, i := t.root, 0
	for i < len(tokens) {
		c, ok := n.kids[tokens[i]]
		if !ok {
			break
		}
		k := lcp(c.edge, tokens[i:])
		i += k
		if k < len(c.edge) {
			break
		}
		n = c
	}
	return i
}

func (t *Tree) Size() int { return t.size }
