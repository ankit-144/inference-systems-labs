package model

import (
	"math"
	"testing"
)

func TestKVBytesPerToken(t *testing.T) {
	// 2 * 32 layers * 8 kv heads * 128 dim * 2 bytes = 131072
	if got := Llama8B.KVBytesPerToken(); got != 131072 {
		t.Fatalf("got %v want 131072", got)
	}
}

func TestDecodeIsMemoryBoundAtSmallBatch(t *testing.T) {
	s := Step{NewTokens: 1, CtxTokens: 1000}
	if Bound(Llama8B, A100, DefaultEff, s) != "memory" {
		t.Fatal("batch-1 decode must be memory-bound")
	}
	big := Step{NewTokens: 4096, CtxTokens: 0}
	if Bound(Llama8B, A100, DefaultEff, big) != "compute" {
		t.Fatal("a 4096-token prefill must be compute-bound")
	}
}

func TestBatchingAmortisesWeights(t *testing.T) {
	t1 := StepTime(Llama8B, A100, DefaultEff, Step{NewTokens: 1, CtxTokens: 512})
	t32 := StepTime(Llama8B, A100, DefaultEff, Step{NewTokens: 32, CtxTokens: 32 * 512})
	if t32 > 3*t1 { // 32x the tokens for far less than 32x the time
		t.Fatalf("batching should be nearly free at small batch: t1=%v t32=%v", t1, t32)
	}
}

func TestRidgeMatchesCrossover(t *testing.T) {
	r := RidgeTokens(Llama8B, A100, DefaultEff)
	lo := Bound(Llama8B, A100, DefaultEff, Step{NewTokens: int(r * 0.9)})
	hi := Bound(Llama8B, A100, DefaultEff, Step{NewTokens: int(math.Ceil(r * 1.1))})
	if lo != "memory" || hi != "compute" {
		t.Fatalf("ridge=%v lo=%s hi=%s", r, lo, hi)
	}
}

func TestKVCapacity(t *testing.T) {
	n := KVCapacityTokens(Llama8B, A100, 0.1)
	// (72e9 - 16e9) / 131072 ~ 427k tokens
	if n < 400000 || n > 450000 {
		t.Fatalf("unexpected capacity %d", n)
	}
	if KVCapacityTokens(Llama70B, Hardware{MemBytes: 80e9}, 0.1) != 0 {
		t.Fatal("70B fp16 weights (140GB) cannot fit on one 80GB GPU")
	}
}
