# Chapter 08 · Quantization and tensor/pipeline parallelism

> **Question to answer first:** a 70B model needs 140 GB in fp16. Your GPUs have 80 GB. What are your options, and what does each cost?

## Run it

```bash
make lab CH=08
go test -race ./pkg/quant ./pkg/parallel
make exercise CH=08 ; make solution CH=08
```

## Measured output (`make lab CH=08`)

### 1. Llama-70B-like memory & decode speed across precisions

| dtype | GPU | wgt (GB) | fits? | KV tok | b=1 tok/s | b=32 tok/s |
|---|---|---|---|---|---|---|
| fp16 | A100-80GB | 140.0 | false | 0 | 0.0 | 0.0 |
| fp8 | A100-80GB | 70.0 | true | 12,207 | 23.0 | 685.2 |
| fp8 | H100-SXM | 70.0 | true | 12,207 | 37.5 | 1,118.0 |
| w4a16 | A100-80GB | 35.0 | true | 112,915 | 45.1 | 1,095.2 |
| w4a16 | H100-SXM | 35.0 | true | 112,915 | 73.1 | 1,821.7 |
| w4kv8 | H100-SXM | 35.0 | true | 225,830 | 73.4 | 2,056.2 |

### 2. Outlier impact on quantization matmul relative error (4 cols x 40x)

| regime | W8A8 | SmoothQuant-W8A8 | W4A16-g128 | AWQ-W4A16 |
|---|---|---|---|---|
| no-outliers | 1.25% | 1.08% | 10.60% | 10.60% |
| 4x-40x-outliers | 3.81% | 1.26% | 9.18% | 9.18% |

### 3. Tensor parallelism (70B FP16 on A100, 1k ctx/seq)

| link | TP | batch | mem (ms) | comp (ms) | comm (ms) | tot (ms) |
|---|---|---|---|---|---|---|
| NVLink-class | 8 | 1 | 10.75 | 0.11 | 0.81 | 12.06 |
| NVLink-class | 8 | 64 | 12.37 | 7.18 | 1.45 | 14.33 |
| PCIe-Gen4-x16 | 8 | 1 | 10.75 | 0.11 | 2.54 | 13.80 |
| PCIe-Gen4-x16 | 8 | 64 | 12.37 | 7.18 | 11.58 | 24.45 |

### 4. Pipeline parallelism bubble fraction `(p-1)/(m+p-1)`

| stages \ m | 4 | 8 | 16 | 32 | 64 |
|---|---|---|---|---|---|
| p=2 | 20.0% | 11.1% | 5.9% | 3.0% | 1.5% |
| p=4 | 42.9% | 27.3% | 15.8% | 8.6% | 4.5% |
| p=8 | 63.6% | 46.7% | 30.4% | 17.9% | 9.9% |

## Read

- GPTQ (arXiv 2210.17323), AWQ (arXiv 2306.00978), SmoothQuant (arXiv 2211.10438), LLM.int8() (arXiv 2208.07339).
- Megatron-LM (arXiv 1909.08053), GPipe (arXiv 1811.06965), Pope et al. (arXiv 2211.05102).

## Build it yourself

`labs/08-quantization-parallelism/exercise/exercise.go`: implement `QuantizeGroupInt4`, `DequantizeGroupInt4`, and
`PipelineBubbleFraction`.
