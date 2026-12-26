package miniserve

import (
	"fmt"
	"io"
	"sort"
	"sync"
)

// Hist is a fixed-bucket histogram that renders in Prometheus text format (no client library needed).
type Hist struct {
	mu      sync.Mutex
	Bounds  []float64
	counts  []uint64
	sum     float64
	n       uint64
	samples []float64 // kept for exact percentiles in tests and the loadgen-style summary
}

func NewHist(bounds ...float64) *Hist {
	return &Hist{Bounds: bounds, counts: make([]uint64, len(bounds)+1)}
}

func (h *Hist) Observe(v float64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	i := sort.SearchFloat64s(h.Bounds, v)
	h.counts[i]++
	h.sum += v
	h.n++
	if len(h.samples) < 200000 {
		h.samples = append(h.samples, v)
	}
}

// Quantile returns an exact quantile (0..1) over retained samples.
func (h *Hist) Quantile(q float64) float64 {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.samples) == 0 {
		return 0
	}
	s := append([]float64(nil), h.samples...)
	sort.Float64s(s)
	return s[min(len(s)-1, int(q*float64(len(s))))]
}

func (h *Hist) Count() uint64 { h.mu.Lock(); defer h.mu.Unlock(); return h.n }

func (h *Hist) write(w io.Writer, name, help string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s histogram\n", name, help, name)
	cum := uint64(0)
	for i, b := range h.Bounds {
		cum += h.counts[i]
		fmt.Fprintf(w, "%s_bucket{le=\"%g\"} %d\n", name, b, cum)
	}
	cum += h.counts[len(h.Bounds)]
	fmt.Fprintf(w, "%s_bucket{le=\"+Inf\"} %d\n%s_sum %g\n%s_count %d\n", name, cum, name, h.sum, name, h.n)
}
