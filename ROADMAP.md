# Roadmap and status

Legend: DONE = runs, tested, README with measured results. OUTLINE = README with plan only, no code.

| # | Chapter | Experiment | Oracle tests | Exercise + solution | README | Status |
|---|---|---|---|---|---|---|
| 01 | GPU / roofline | `make lab CH=01` | pkg/model | (extension idea in README) | yes | DONE |
| 02 | KV cache | `make lab CH=02` | pkg/toy | yes | yes | DONE |
| 03 | Batching | `make lab CH=03` | pkg/sim | yes | yes | DONE |
| 04 | Paged KV | `make lab CH=04` | pkg/kv, pkg/sim | yes | yes | DONE |
| 05 | Prefix cache | `make lab CH=05` | pkg/radix | yes | yes | DONE |
| 06 | Chunked prefill | `make lab CH=06` | pkg/sim | yes | yes | DONE |
| 07 | Speculative decoding | `make lab CH=07` | pkg/spec | yes | yes | DONE |
| 08 | Quantization, TP/PP | `make lab CH=08` | pkg/quant, pkg/parallel | yes | yes | DONE |
| 09 | Disaggregation, routing, autoscaling | `make lab CH=09` | pkg/fleet | yes | yes | DONE |
| 10 | Observability, evals, failure injection | `make lab CH=10` | pkg/observe, capstone | yes | yes | DONE |
| 11 | Agent runtime (leases, durable runs) | `make lab CH=11` | pkg/agent | yes | yes | DONE |
| 12 | Capstone miniserve | `make serve`, `make loadtest`, `make bench` | internal/miniserve (race detector) | extension menu | yes + write-up template | DONE |
| - | Interactive learning site | `make site-dev` / `make site-build` | vitest + headless Chrome check.mjs | 15 pages + interactive widgets | `site/` | DONE |

## Suggested order for the TODO chapters (highest interview value first)

1. **09 routing + autoscaling** (fleet simulator on `pkg/sim`; also feeds capstone extension 4 and 5). Builds on your load balancing and
   service discovery experience.
2. **11 agent runtime** (Go; leases, fencing tokens, durable event log). Your FluxKV and queue background is a strong fit.
3. **10 observability/evals/failure injection** (Grafana on miniserve, goodput in loadgen, failure scenarios).
4. **08 quantization and parallelism** (pure math simulators; lowest priority if you will not touch GPUs).

## Known limitations

- `pkg/sim` removes finished sequences from a static batch immediately (real padded batches still pay for them), so static
  batching is flattered. Chunked-prefill cost of repeated KV reads is not modelled.
- miniserve at high `-time-scale` inflates small latencies (timer granularity). Use low scale at low rates.
- Hardware presets are approximate; there is no attention-FLOPs term, no multi-GPU, no real network.
- Diagrams were syntax/smoke-tested with node only; they were not opened in a browser.
- Paper citations list arXiv IDs from memory of the literature; verify each before quoting in an interview or write-up.

## Ideas after the chapters

- A real-GPU appendix: run vLLM or SGLang (you have `~/dev/sglang`) on a rented GPU and compare against the simulator's shape.
- Read-the-code sessions: vLLM scheduler, SGLang radix cache, and DeepInfer, mapped to chapters 03, 04, 05.
