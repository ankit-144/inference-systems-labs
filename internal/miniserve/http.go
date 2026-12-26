package miniserve

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
)

// CompletionRequest is a deliberately tiny subset of the OpenAI-style API. The "prompt" is only measured
// (in whitespace-separated words) or given directly as PromptTokens; the fake model never reads it.
type CompletionRequest struct {
	Prompt       string `json:"prompt"`
	PromptTokens int    `json:"prompt_tokens"`
	MaxTokens    int    `json:"max_tokens"`
	Stream       bool   `json:"stream"`
}

// Handler exposes POST /v1/completions, GET /metrics and GET /healthz.
func (e *Engine) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/completions", e.handleCompletions)
	mux.HandleFunc("GET /metrics", e.handleMetrics)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		if e.draining.Load() {
			http.Error(w, "draining", http.StatusServiceUnavailable)
			return
		}
		fmt.Fprintln(w, "ok")
	})
	return mux
}

func (e *Engine) handleCompletions(w http.ResponseWriter, r *http.Request) {
	var req CompletionRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		http.Error(w, "bad json", http.StatusBadRequest)
		return
	}
	if req.PromptTokens == 0 {
		req.PromptTokens = max(1, len(strings.Fields(req.Prompt)))
	}
	if req.MaxTokens <= 0 || req.MaxTokens > 8192 {
		http.Error(w, "max_tokens must be in 1..8192", http.StatusBadRequest)
		return
	}
	// r.Context() is cancelled when the client disconnects: the engine frees the slot and KV blocks.
	job, err := e.Submit(r.Context(), req.PromptTokens, req.MaxTokens)
	switch {
	case errors.Is(err, ErrOverloaded):
		w.Header().Set("Retry-After", "1")
		http.Error(w, "overloaded", http.StatusTooManyRequests)
		return
	case errors.Is(err, ErrDraining):
		http.Error(w, "draining", http.StatusServiceUnavailable)
		return
	case errors.Is(err, ErrTooLong):
		http.Error(w, err.Error(), http.StatusRequestEntityTooLarge)
		return
	case err != nil:
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if req.Stream {
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		fl, _ := w.(http.Flusher)
		for ev := range job.Events {
			fmt.Fprintf(w, "data: {\"index\":%d,\"token\":%d}\n\n", ev.Index, ev.Token)
			if fl != nil {
				fl.Flush()
			}
		}
		if job.Err == nil {
			fmt.Fprint(w, "data: [DONE]\n\n")
		}
		return
	}
	toks := []int{}
	for ev := range job.Events {
		toks = append(toks, ev.Token)
	}
	if job.Err != nil {
		http.Error(w, job.Err.Error(), http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"tokens": toks, "n": len(toks)})
}

func (e *Engine) handleMetrics(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4")
	g := func(name, help string, v float64) {
		fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s gauge\n%s %g\n", name, help, name, name, v)
	}
	g("mini_queue_depth", "requests waiting for a batch slot or KV blocks", float64(e.QueueDepth()))
	g("mini_running_sequences", "sequences in the running batch", float64(e.Running()))
	g("mini_kv_blocks_used", "KV blocks allocated", float64(e.KVUsedBlocks()))
	g("mini_kv_blocks_total", "KV blocks capacity", float64(e.cfg.KVBlocks))
	for _, c := range []string{"requests_ok", "requests_cancelled", "rejected_overloaded", "rejected_draining", "rejected_too_long", "preemptions"} {
		fmt.Fprintf(w, "# TYPE mini_%s_total counter\nmini_%s_total %d\n", c, c, e.M.Get(c))
	}
	e.M.TTFT.write(w, "mini_ttft_seconds", "time to first token (simulated seconds)")
	e.M.ITL.write(w, "mini_itl_seconds", "inter-token latency (simulated seconds)")
	e.M.E2E.write(w, "mini_e2e_seconds", "end to end latency (simulated seconds)")
	e.M.StepSec.write(w, "mini_step_seconds", "engine step duration (simulated seconds)")
}
