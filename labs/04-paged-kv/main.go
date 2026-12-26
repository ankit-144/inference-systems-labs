// Lab 04: paged KV cache vs contiguous reservation: waste, fragmentation, batch size, copy-on-write.
package main

import (
	"fmt"
	"math/rand"

	"inferencelabs/pkg/kv"
	"inferencelabs/pkg/sim"
)

func main() {
	const capacity = 64 * 1024 // KV slots
	const maxLen = 4096
	r := rand.New(rand.NewSource(7))
	// Each sequence's CURRENT length is what is really in the cache. Output length is unknown at admission,
	// so the contiguous allocator must reserve for the worst case.
	cur := func() int { return 50 + int(300*r.ExpFloat64()) }

	fmt.Println("== 1. How many sequences fit? (capacity 64k token slots, reserve = 4096 per sequence)")
	c := kv.NewContig(capacity)
	n := 0
	for ; ; n++ {
		if c.Allocate(n, maxLen, min(cur(), maxLen)) != nil {
			break
		}
	}
	cs := c.Stats()
	fmt.Printf("contiguous: %3d sequences, %5.1f%% of memory allocated, only %4.1f%% holds real tokens (internal waste %4.1f%%)\n",
		n, 100*float64(cs.SlotsUsed)/capacity, 100*cs.Utilization(), 100*cs.InternalWaste())
	for _, bs := range []int{1, 8, 16, 32, 128} {
		p := kv.NewPaged(capacity/bs, bs)
		r2 := rand.New(rand.NewSource(7))
		m := 0
		for ; ; m++ {
			if p.Allocate(m, min(50+int(300*r2.ExpFloat64()), maxLen)) != nil {
				break
			}
		}
		s := p.Stats()
		fmt.Printf("paged bs=%-3d %3d sequences, %5.1f%% allocated, %4.1f%% real tokens (internal waste %4.1f%%)\n",
			bs, m, 100*float64(s.SlotsUsed)/capacity, 100*s.Utilization(), 100*s.InternalWaste())
	}

	fmt.Println("\n== 2. External fragmentation: contiguous allocator at ~85-95% occupancy (reservations 256..4096)")
	c2 := kv.NewContig(capacity)
	r3 := rand.New(rand.NewSource(11))
	live := []int{}
	id, failsWithFree, fails := 0, 0, 0
	sumFree, sumHole := 0.0, 0.0
	for i := 0; i < 20000; i++ {
		if c2.Stats().SlotsUsed < capacity*9/10 || len(live) == 0 {
			sz := 256 + r3.Intn(3841)
			if c2.Allocate(id, sz, 100) == nil {
				live = append(live, id)
			} else {
				fails++
				if c2.FreeSlots() >= sz { // enough memory in total, but not in one piece
					failsWithFree++
					sumFree += float64(c2.FreeSlots())
					sumHole += float64(c2.LargestHole())
				}
			}
			id++
		} else {
			k := r3.Intn(len(live))
			c2.Free(live[k])
			live = append(live[:k], live[k+1:]...)
		}
	}
	if failsWithFree > 0 {
		fmt.Printf("when an allocation was refused (%d of %d attempts) the allocator still held on average %.0f free slots (%.0f%% of memory) but its largest hole was only %.0f slots\n",
			failsWithFree, fails, sumFree/float64(failsWithFree), 100*sumFree/float64(failsWithFree)/capacity, sumHole/float64(failsWithFree))
	} else {
		fmt.Printf("%d failures, none caused by fragmentation in this run\n", fails)
	}

	fmt.Println("\n== 3. Copy-on-write: 1 prompt of 1000 tokens, 8 parallel samples (n=8)")
	p := kv.NewPaged(1024, 16)
	p.Allocate(0, 1000)
	for i := 1; i < 8; i++ {
		p.Fork(0, i)
	}
	shared := p.Stats()
	for i := 0; i < 8; i++ {
		for t := 0; t < 100; t++ {
			p.Append(i)
		}
	}
	after := p.Stats()
	fmt.Printf("after fork: %d slots used for 8 sequences (a copy-per-sequence design needs %d)\n", shared.SlotsUsed, 8*1008)
	fmt.Printf("after 100 tokens each: %d slots used vs %d without sharing\n", after.SlotsUsed, 8*1100)

	fmt.Println("\n== 4. End to end: KV squeezed to 40k tokens, continuous batching, 40 req/s")
	w := sim.Workload{Seed: 42, N: 500, Rate: 40, PromptMedian: 300, PromptSigma: 0.8, OutMedian: 150, OutSigma: 0.9, MaxLen: 4096}
	reqs := w.Generate()
	fmt.Println(" KV mode    tok/s   avg batch   KV util   preemptions   E2E p99")
	for _, km := range []sim.KVMode{sim.KVReserve, sim.KVPaged} {
		cfg := sim.DefaultConfig(sim.Continuous)
		cfg.KV, cfg.KVTokens, cfg.MaxSeqs = km, 40000, 256
		x := sim.Run(cfg, reqs)
		fmt.Printf(" %-8s %7.0f   %8.1f   %6.1f%%   %10d   %7.2fs\n", km, x.Throughput, x.AvgBatch, 100*x.AvgKVUtil, x.Preemptions, x.E2Ep99)
	}
}
