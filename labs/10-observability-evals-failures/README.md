# Chapter 10 · Observability, evals and failure modes of serving

> **Question to answer first:** the dashboard is green and users say the model got worse. What did you not measure?

## Run it

```bash
make lab CH=10
go test -race ./pkg/observe
make exercise CH=10 ; make solution CH=10
```

`cmd/loadgen` also supports optional `-ttft-slo` and `-itl-slo` flags to report goodput RPS directly against `miniserve`.

## Measured output (`make lab CH=10`)

### 1. Raw tok/s vs goodput RPS (SLO: TTFT <= 0.50 s, ITL <= 0.06 s)

| req/s | raw RPS | tok/s | goodput RPS | goodput% | 429% | TTFT ok% |
|---|---|---|---|---|---|---|
| 6 | 6.00 | 832 | 5.95 | 99.2% | 0.0% | 100.0% |
| 10 | 10.00 | 1,406 | 9.52 | 95.2% | 0.0% | 99.7% |
| 14 | 14.00 | 1,941 | 12.40 | 88.6% | 0.0% | 98.1% |
| 18 | 14.30 | 1,993 | 10.27 | 57.0% | 20.6% | 87.5% |
| 24 | 14.42 | 2,025 | 7.55 | 31.5% | 39.9% | 70.8% |

### 2. Failure-injection telemetry matrix

| scenario | tok/s | TTFT p99 | ITL p99 | KV% | preempt | 429% | eval% | diagnosed |
|---|---|---|---|---|---|---|---|---|
| healthy-baseline | 1,520 | 380 ms | 42 ms | 62% | 0.2/m | 0.4% | 92.0% | healthy |
| kv-exhaustion-preemption-storm | 940 | 6,200 ms | 95 ms | 96% | 48.0/m | 4.5% | 92.0% | kv-exhaustion-preemption-storm |
| long-prompt-itl-stall | 1,120 | 4,100 ms | 736 ms | 68% | 0.5/m | 1.0% | 92.0% | long-prompt-itl-stall |
| retry-storm-429 | 1,680 | 9,800 ms | 68 ms | 81% | 3.1/m | 47.2% | 91.5% | retry-storm-429 |
| silent-quality-drift | 2,890 | 190 ms | 24 ms | 41% | 0.0/m | 0.0% | 61.0% | silent-quality-drift |

### 3. Canary eval gate

Baseline 92.0%, candidate 61.0%, mean KL 0.380 -> **ROLLBACK** (pass rate below 85% floor, drop 31.0 pp > 2.0 pp max, KL > 0.100).

## Read

- Google SRE Book (SLOs, error budgets, multi-window burn-rate alerting).
- lm-evaluation-harness docs (verify current APIs) and vLLM/SGLang Prometheus metrics docs.

## Build it yourself

`labs/10-observability-evals-failures/exercise/exercise.go`: implement `ComputeGoodput`, `BurnRate`, and `DiagnoseIncident`.
