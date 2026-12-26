package miniserve

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func fast() Config {
	c := DefaultConfig()
	c.TimeScale = 500
	return c
}

func drain(j *Job) int {
	n := 0
	for range j.Events {
		n++
	}
	return n
}

func TestGeneratesExactlyMaxTokens(t *testing.T) {
	e := NewEngine(fast())
	j, err := e.Submit(context.Background(), 100, 17)
	if err != nil {
		t.Fatal(err)
	}
	if n := drain(j); n != 17 || j.Err != nil {
		t.Fatalf("n=%d err=%v", n, j.Err)
	}
	if e.KVUsedBlocks() != 0 {
		t.Fatalf("KV leak: %d blocks", e.KVUsedBlocks())
	}
}

func TestBatchesConcurrentRequests(t *testing.T) {
	e := NewEngine(fast())
	var wg sync.WaitGroup
	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			j, err := e.Submit(context.Background(), 50, 40)
			if err != nil {
				t.Error(err)
				return
			}
			drain(j)
		}()
	}
	wg.Wait()
	// 32 requests x 40 tokens = 1280 tokens. If they ran one at a time we would see ~1280 decode steps;
	// batched, far fewer.
	if steps := e.M.StepSec.Count(); steps > 400 {
		t.Fatalf("expected batching, saw %d steps for 32x40 tokens", steps)
	}
	if e.M.Get("requests_ok") != 32 {
		t.Fatal("not all finished")
	}
}

func TestBackpressure(t *testing.T) {
	c := fast()
	c.MaxSeqs, c.MaxQueue, c.TimeScale = 1, 3, 20
	e := NewEngine(c)
	var jobs []*Job
	rej := 0
	for i := 0; i < 20; i++ {
		j, err := e.Submit(context.Background(), 10, 200)
		if err == ErrOverloaded {
			rej++
		} else if err != nil {
			t.Fatal(err)
		} else {
			jobs = append(jobs, j)
		}
	}
	if rej == 0 {
		t.Fatal("a bounded queue must reject when full")
	}
	for _, j := range jobs {
		drain(j)
	}
}

func TestCancelFreesSlotAndKV(t *testing.T) {
	c := fast()
	c.TimeScale = 50
	e := NewEngine(c)
	ctx, cancel := context.WithCancel(context.Background())
	j, _ := e.Submit(ctx, 100, 5000)
	<-j.Events // started
	cancel()
	drain(j)
	deadline := time.Now().Add(2 * time.Second)
	for e.Running() != 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if e.Running() != 0 || e.KVUsedBlocks() != 0 {
		t.Fatalf("running=%d kv=%d after cancel", e.Running(), e.KVUsedBlocks())
	}
	if e.M.Get("requests_cancelled") != 1 {
		t.Fatal("cancel not counted")
	}
}

func TestPreemptionStillDeliversEveryToken(t *testing.T) {
	c := fast()
	c.KVBlocks = 40 // 640 tokens total: forces preemption with 8 x ~150
	e := NewEngine(c)
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			j, err := e.Submit(context.Background(), 40, 100)
			if err != nil {
				t.Error(err)
				return
			}
			idx := 0
			for ev := range j.Events {
				if ev.Index != idx {
					t.Errorf("token index %d want %d (duplicate or gap after preemption)", ev.Index, idx)
					return
				}
				idx++
			}
			if idx != 100 {
				t.Errorf("got %d tokens", idx)
			}
		}()
	}
	wg.Wait()
	if e.M.Get("preemptions") == 0 {
		t.Fatal("test did not exercise preemption")
	}
	if e.KVUsedBlocks() != 0 {
		t.Fatal("KV leak")
	}
}

func TestTooLongRejected(t *testing.T) {
	c := fast()
	c.KVBlocks = 4
	e := NewEngine(c)
	if _, err := e.Submit(context.Background(), 1000, 1000); err != ErrTooLong {
		t.Fatalf("got %v", err)
	}
}

func TestGracefulShutdownDrains(t *testing.T) {
	e := NewEngine(fast())
	j, _ := e.Submit(context.Background(), 20, 30)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	go e.Shutdown(ctx)
	time.Sleep(5 * time.Millisecond)
	if _, err := e.Submit(context.Background(), 1, 1); err != ErrDraining {
		t.Fatalf("new work during drain must be refused, got %v", err)
	}
	if n := drain(j); n != 30 {
		t.Fatalf("in-flight request lost tokens: %d", n)
	}
}

func TestHTTPStreamAndMetrics(t *testing.T) {
	e := NewEngine(fast())
	srv := httptest.NewServer(e.Handler())
	defer srv.Close()
	resp, err := http.Post(srv.URL+"/v1/completions", "application/json", strings.NewReader(`{"prompt":"hello there world","max_tokens":5,"stream":true}`))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	sc := bufio.NewScanner(resp.Body)
	data, done := 0, false
	for sc.Scan() {
		l := sc.Text()
		if strings.HasPrefix(l, "data: [DONE]") {
			done = true
		} else if strings.HasPrefix(l, "data: ") {
			var m map[string]int
			if json.Unmarshal([]byte(l[6:]), &m) != nil {
				t.Fatalf("bad event %q", l)
			}
			data++
		}
	}
	if data != 5 || !done {
		t.Fatalf("data=%d done=%v", data, done)
	}
	m, _ := http.Get(srv.URL + "/metrics")
	b := make([]byte, 1<<16)
	n, _ := m.Body.Read(b)
	if !strings.Contains(string(b[:n]), "mini_ttft_seconds_count 1") {
		t.Fatalf("metrics missing ttft:\n%s", b[:n])
	}
}

func TestHTTP429(t *testing.T) {
	c := fast()
	c.MaxSeqs, c.MaxQueue, c.TimeScale = 1, 1, 5
	e := NewEngine(c)
	srv := httptest.NewServer(e.Handler())
	defer srv.Close()
	codes := make(chan int, 10)
	for i := 0; i < 10; i++ {
		go func() {
			r, err := http.Post(srv.URL+"/v1/completions", "application/json", strings.NewReader(`{"prompt_tokens":10,"max_tokens":100}`))
			if err != nil {
				codes <- 0
				return
			}
			r.Body.Close()
			if r.StatusCode == 429 && r.Header.Get("Retry-After") == "" {
				codes <- -1
				return
			}
			codes <- r.StatusCode
		}()
	}
	got429 := false
	for i := 0; i < 10; i++ {
		switch <-codes {
		case 429:
			got429 = true
		case -1:
			t.Fatal("429 without Retry-After")
		}
	}
	if !got429 {
		t.Fatal("expected at least one 429")
	}
}
