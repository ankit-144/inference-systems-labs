# Inference systems labs

Hands-on chapters for the **systems side of LLM engineering**: inference/serving, ML platform, agent runtimes. No model
research, no training math, and **no GPU**: every lab is a CPU simulator or a small Go service you run on a laptop.
It is the sequel to `~/dev/system-design-basics` in the same style: a question first, a measured experiment, the theory
and papers, then *build part of it yourself* against an oracle test, then interview questions with model answers.

**Start here:** [docs/CURRICULUM.md](docs/CURRICULUM.md) · [ROADMAP.md](ROADMAP.md) (what is built, what is TODO) ·
[docs/INTERVIEW_PREP.md](docs/INTERVIEW_PREP.md) · [docs/OPPORTUNITIES.md](docs/OPPORTUNITIES.md) ·
interactive learning site: `make site-dev` (or open `site/dist/index.html` after `make site-build`).

## Quick start (Go 1.25+, nothing else)

```bash
make help
make lab CH=01            # run a chapter's experiment (prints the measured tables)
make test                 # oracle tests for every package, with the race detector
make exercise CH=04       # YOUR implementation vs the oracle (fails until you write it)
make solution CH=04       # the reference solution passes the same oracle
make serve                # the capstone mini inference server on :8080
make loadtest RATE=10     # open-loop load against it
make bench                # static vs continuous benchmark -> bench/results.md
```

## Two layers, as in system-design-basics

- **Outside in:** the capstone server (`labs/12-capstone-miniserve`): queue, batching, streaming, backpressure, metrics, load
  generator. Break it, watch the metrics.
- **Inside out:** the internals built from scratch and proven by oracle tests: roofline model, toy attention with a real KV cache,
  paged block allocator with copy-on-write, radix prefix cache, an iteration-level scheduler simulator with chunked prefill,
  speculative-sampling correctness.

## Chapters

| # | Chapter | Question | Status |
|---|---|---|---|
| 01 | [GPU basics and the roofline](labs/01-gpu-roofline/README.md) | why do 64 users cost barely more than 1? | built |
| 02 | [Token loop and KV cache](labs/02-kv-cache/README.md) | what does not recomputing cost? | built + exercise |
| 03 | [Static vs continuous batching](labs/03-batching/README.md) | who waits for whom? | built + exercise |
| 04 | [PagedAttention](labs/04-paged-kv/README.md) | how much memory do you reserve for an unknown output length? | built + exercise |
| 05 | [Prefix caching / radix tree](labs/05-prefix-cache/README.md) | how much prefill is wasted recomputing shared prompts? | built + exercise |
| 06 | [Chunked prefill](labs/06-chunked-prefill/README.md) | what do streaming users see when a long prompt arrives? | built + exercise |
| 07 | [Speculative decoding](labs/07-speculative/README.md) | can idle compute buy more tokens per weight read? | built + exercise |
| 08 | [Quantization and parallelism](labs/08-quantization-parallelism/README.md) | 140 GB model, 80 GB GPU: options? | built + exercise |
| 09 | [Disaggregation, routing, autoscaling](labs/09-disaggregation-routing/README.md) | what does the router need to know? | built + exercise |
| 10 | [Observability, evals, failures](labs/10-observability-evals-failures/README.md) | dashboard green, users unhappy: why? | built + exercise |
| 11 | [Agent runtime](labs/11-agent-runtime/README.md) | worker dies at minute 31 of a 40-minute run | built + exercise |
| 12 | [Capstone: miniserve](labs/12-capstone-miniserve/README.md) | portfolio-ready inference server | built |

## Honesty rules for this repo

- The GPU is a model (`pkg/model`, roofline plus efficiency factors). Results show *mechanisms and shapes*, not vLLM benchmarks.
  Every chapter says where the model is optimistic.
- Hardware numbers are rough public datasheet figures; paper IDs are given so you can verify claims before quoting them.
- Where a number in a README is from a run, it was produced by the command shown; rerun it, it is deterministic (seeded).

## Layout

```
pkg/model     roofline step time, KV sizing           pkg/kv      paged + contiguous KV allocators
pkg/toy       toy attention LM with a KV cache        pkg/radix   radix-tree prefix cache with LRU + pinning
pkg/sim       scheduler simulator (static/continuous/chunked, paged/reserve KV, preemption)
pkg/spec      speculative decoding math + exact accept rule
internal/miniserve + cmd/miniserve + cmd/loadgen      the capstone     scripts/bench.sh  benchmark sweep
labs/NN-*/    README, main.go (experiment), exercise/ (stub + oracle), solution/ (reference)
docs/         curriculum, interview prep, opportunities, interactive diagrams
```
