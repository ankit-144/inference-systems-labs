package parallel

import (
	"math"
	"testing"

	"inferencelabs/pkg/model"
)

func TestPipelineBubbleMatchesSimulation(t *testing.T) {
	for _, stages := range []int{2, 4, 8} {
		for _, m := range []int{4, 8, 16, 32} {
			got := SimulatePipeline(stages, m, 0.01, "1f1b")
			want := PipelineBubbleFraction(stages, m)
			if math.Abs(got.BubbleFraction-want) > 1e-9 {
				t.Fatalf("stages=%d m=%d: sim bubble=%.6f formula=%.6f", stages, m, got.BubbleFraction, want)
			}
			if got.PeakActivations > stages {
				t.Fatalf("1f1b peak activations %d > stages %d", got.PeakActivations, stages)
			}
		}
	}
}

func TestTensorParallelPCIeSlowerThanNVLink(t *testing.T) {
	step := model.Step{NewTokens: 32, CtxTokens: 32 * 1024}
	nv := TensorParallelStep(model.Llama70B, model.A100, model.DefaultEff, step, 8, 8192, NVLink)
	pc := TensorParallelStep(model.Llama70B, model.A100, model.DefaultEff, step, 8, 8192, PCIe)
	if !(nv.FitsPerGPU && pc.FitsPerGPU) {
		t.Fatal("70B should fit on 8x80GB GPUs under TP=8")
	}
	if !(pc.CommSec > nv.CommSec*5) {
		t.Fatalf("expected PCIe comm (%.4fs) >> NVLink comm (%.4fs)", pc.CommSec, nv.CommSec)
	}
	if !(pc.TotalSec > nv.TotalSec) {
		t.Fatalf("expected PCIe total > NVLink total")
	}
}

func TestTP1HasZeroComm(t *testing.T) {
	r := TensorParallelStep(model.Llama8B, model.A100, model.DefaultEff, model.Step{NewTokens: 16, CtxTokens: 16000}, 1, 4096, PCIe)
	if r.CommSec != 0 {
		t.Fatalf("expected 0 comm at TP=1, got %v", r.CommSec)
	}
}
