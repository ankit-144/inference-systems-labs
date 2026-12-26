// Package radix is a token-level radix tree for prefix caching (the idea behind SGLang's RadixAttention and
// vLLM's automatic prefix caching). Each edge holds a run of tokens; a path from the root is a prompt prefix
// whose KV cache is already computed. Capacity is counted in tokens; eviction removes least-recently-used
// leaves that no running request has pinned.
package radix

type node struct {
	edge     []int
	children map[int]*node
	parent   *node
	last     int64
	pins     int
}

type Tree struct {
	root     *node
	Capacity int // max cached tokens
	size     int
	clock    int64
	Evicted  int // tokens evicted so far
}

func New(capacity int) *Tree {
	return &Tree{root: &node{children: map[int]*node{}}, Capacity: capacity}
}

func (t *Tree) Size() int { return t.size }

func common(a, b []int) int {
	n := min(len(a), len(b))
	i := 0
	for i < n && a[i] == b[i] {
		i++
	}
	return i
}

// walk follows tokens from the root and returns the matched length and the visited nodes (the last one
// possibly only partly matched). It does not modify the tree.
func (t *Tree) walk(tokens []int) (matched int, path []*node) {
	n := t.root
	for matched < len(tokens) {
		c, ok := n.children[tokens[matched]]
		if !ok {
			break
		}
		k := common(c.edge, tokens[matched:])
		matched += k
		path = append(path, c)
		if k < len(c.edge) {
			break
		}
		n = c
	}
	return matched, path
}

// Match returns how many leading tokens of `tokens` are cached, and marks those nodes recently used.
func (t *Tree) Match(tokens []int) int {
	m, path := t.walk(tokens)
	t.clock++
	for _, n := range path {
		n.last = t.clock
	}
	return m
}

// MatchAndPin is Match plus protection from eviction until the returned function is called: a running
// request is reading those blocks, so they must not disappear. Pinning a partly matched edge splits it so
// that only the matched part is pinned.
func (t *Tree) MatchAndPin(tokens []int) (int, func()) {
	m, path := t.walk(tokens)
	t.clock++
	if len(path) > 0 {
		last := path[len(path)-1]
		consumed := m
		for _, n := range path[:len(path)-1] {
			consumed -= len(n.edge)
		}
		if consumed < len(last.edge) {
			path[len(path)-1] = t.split(last, consumed)
		}
	}
	for _, n := range path {
		n.last = t.clock
		n.pins++
	}
	return m, func() {
		for _, n := range path {
			n.pins--
		}
	}
}

// split cuts node n after k tokens: n keeps the first k (and becomes the parent), a new child keeps the rest.
func (t *Tree) split(n *node, k int) *node {
	rest := &node{edge: n.edge[k:], children: n.children, parent: n, last: n.last, pins: n.pins}
	for _, c := range rest.children {
		c.parent = rest
	}
	n.edge = n.edge[:k:k]
	n.children = map[int]*node{rest.edge[0]: rest}
	return n
}

// Insert stores the full token sequence (sharing whatever prefix exists) and returns how many NEW tokens
// were added. It then evicts down to capacity.
func (t *Tree) Insert(tokens []int) int {
	t.clock++
	n := t.root
	i, added := 0, 0
	for i < len(tokens) {
		c, ok := n.children[tokens[i]]
		if !ok {
			leaf := &node{edge: append([]int(nil), tokens[i:]...), children: map[int]*node{}, parent: n, last: t.clock}
			n.children[tokens[i]] = leaf
			added += len(leaf.edge)
			break
		}
		k := common(c.edge, tokens[i:])
		if k < len(c.edge) {
			t.split(c, k)
		}
		c.last = t.clock
		i += k
		n = c
	}
	t.size += added
	t.evict()
	return added
}

func (t *Tree) evict() {
	for t.size > t.Capacity {
		var victim *node
		var scan func(n *node)
		scan = func(n *node) {
			if len(n.children) == 0 && n != t.root && n.pins == 0 {
				if victim == nil || n.last < victim.last {
					victim = n
				}
			}
			for _, c := range n.children {
				scan(c)
			}
		}
		scan(t.root)
		if victim == nil {
			return // everything is pinned; allow temporary overflow
		}
		delete(victim.parent.children, victim.edge[0])
		t.size -= len(victim.edge)
		t.Evicted += len(victim.edge)
	}
}
