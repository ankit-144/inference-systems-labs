// loadgen: open-loop (Poisson) or closed-loop load against miniserve (or any server with the same API).
// Open loop sends on schedule whether or not earlier requests finished, which is how real users behave
// (and avoids "coordinated omission": a slow server must not slow the generator). Latencies are measured
// from the SCHEDULED send time.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

type res struct {
	status    int
	ttft, e2e float64
	itls      []float64
	tokens    int
	errored   bool
}

func pct(xs []float64, p float64) float64 {
	if len(xs) == 0 {
		return math.NaN()
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	return s[min(len(s)-1, int(p/100*float64(len(s))))]
}

func main() {
	url := flag.String("url", "http://localhost:8080", "server base URL")
	rate := flag.Float64("rate", 10, "open loop: SIMULATED requests per second (sent at rate*time-scale per wall second)")
	closed := flag.Int("closed", 0, "closed loop: this many concurrent clients (overrides -rate)")
	dur := flag.Duration("duration", 20*time.Second, "test length")
	pmed := flag.Float64("prompt", 300, "median prompt tokens")
	omed := flag.Float64("out", 100, "median output tokens")
	scale := flag.Float64("time-scale", 1, "the server's -time-scale; reported latencies are multiplied by it")
	seed := flag.Int64("seed", 1, "RNG seed")
	label := flag.String("label", "", "label for the output row")
	jsonOut := flag.Bool("json", false, "print one JSON line instead of a table row")
	ttftSLO := flag.Float64("ttft-slo", 0, "optional TTFT SLO in simulated seconds for goodput reporting")
	itlSLO := flag.Float64("itl-slo", 0, "optional ITL p99 SLO in simulated seconds for goodput reporting")
	flag.Parse()

	r := rand.New(rand.NewSource(*seed))
	var mu sync.Mutex
	var results []res
	var wg sync.WaitGroup
	client := &http.Client{Timeout: 5 * time.Minute}
	one := func(scheduled time.Time, prompt, out int) {
		defer wg.Done()
		body, _ := json.Marshal(map[string]any{"prompt_tokens": prompt, "max_tokens": out, "stream": true})
		rs := res{}
		resp, err := client.Post(*url+"/v1/completions", "application/json", bytes.NewReader(body))
		if err != nil {
			rs.errored = true
		} else {
			rs.status = resp.StatusCode
			if resp.StatusCode == 200 {
				sc := bufio.NewScanner(resp.Body)
				var last time.Time
				for sc.Scan() {
					if !strings.HasPrefix(sc.Text(), "data: {") {
						continue
					}
					now := time.Now()
					if rs.tokens == 0 {
						rs.ttft = now.Sub(scheduled).Seconds()
					} else {
						rs.itls = append(rs.itls, now.Sub(last).Seconds())
					}
					last = now
					rs.tokens++
				}
				rs.e2e = time.Since(scheduled).Seconds()
			}
			resp.Body.Close()
		}
		mu.Lock()
		results = append(results, rs)
		mu.Unlock()
	}
	logn := func(med float64) int { return max(1, int(med*math.Exp(0.7*r.NormFloat64()))) }
	start := time.Now()
	if *closed > 0 {
		for c := 0; c < *closed; c++ {
			wg.Add(1)
			go func(seed int64) {
				defer wg.Done()
				rr := rand.New(rand.NewSource(seed))
				for time.Since(start) < *dur {
					wg.Add(1)
					one(time.Now(), max(1, int(*pmed*math.Exp(0.7*rr.NormFloat64()))), min(2000, max(1, int(*omed*math.Exp(0.7*rr.NormFloat64())))))
				}
			}(*seed + int64(c))
		}
	} else {
		next := start
		for next.Sub(start) < *dur {
			next = next.Add(time.Duration(r.ExpFloat64() / (*rate * *scale) * float64(time.Second)))
			time.Sleep(time.Until(next))
			wg.Add(1)
			go one(next, logn(*pmed), min(2000, logn(*omed)))
		}
	}
	wg.Wait()
	elapsed := time.Since(start).Seconds()

	var ttft, e2e, itl []float64
	ok, rej, bad, toks := 0, 0, 0, 0
	for _, x := range results {
		switch {
		case x.errored || (x.status != 200 && x.status != 429):
			bad++
		case x.status == 429:
			rej++
		default:
			ok++
			toks += x.tokens
			ttft = append(ttft, x.ttft**scale)
			e2e = append(e2e, x.e2e**scale)
			for _, g := range x.itls {
				itl = append(itl, g**scale)
			}
		}
	}
	simElapsed := elapsed * *scale
	good := 0
	if *ttftSLO > 0 || *itlSLO > 0 {
		for _, x := range results {
			if x.errored || x.status != 200 {
				continue
			}
			ttftOK := *ttftSLO <= 0 || x.ttft**scale <= *ttftSLO
			itlVals := make([]float64, len(x.itls))
			for i, g := range x.itls {
				itlVals[i] = g * *scale
			}
			itlOK := *itlSLO <= 0 || len(itlVals) == 0 || pct(itlVals, 99) <= *itlSLO
			if ttftOK && itlOK {
				good++
			}
		}
	}
	if *jsonOut {
		row := map[string]any{"label": *label, "rate": *rate, "ok": ok, "rejected": rej, "errors": bad,
			"tok_per_s": float64(toks) / simElapsed, "ttft_p50": pct(ttft, 50), "ttft_p99": pct(ttft, 99), "itl_p50": pct(itl, 50), "itl_p99": pct(itl, 99), "e2e_p99": pct(e2e, 99)}
		if *ttftSLO > 0 || *itlSLO > 0 {
			row["goodput_rps"] = float64(good) / simElapsed
			row["goodput_pct"] = 100 * float64(good) / float64(max(1, len(results)))
		}
		json.NewEncoder(os.Stdout).Encode(row)
		return
	}
	fmt.Printf("| %-14s | %6.1f | %5d | %5d | %5d | %8.0f | %7.3f | %7.3f | %7.1f | %7.1f | %7.2f |\n", *label, *rate, ok, rej, bad, float64(toks)/simElapsed,
		pct(ttft, 50), pct(ttft, 99), pct(itl, 50)*1e3, pct(itl, 99)*1e3, pct(e2e, 99))
	if *ttftSLO > 0 || *itlSLO > 0 {
		fmt.Printf("goodput: %.2f req/s (%.1f%% of %d requests met TTFT<=%.3fs, ITL p99<=%.3fs)\n",
			float64(good)/simElapsed, 100*float64(good)/float64(max(1, len(results))), len(results), *ttftSLO, *itlSLO)
	}
}
