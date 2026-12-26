//go:build exercise

package exercise

import (
	"math"
	"testing"

	"inferencelabs/pkg/observe"
)

func TestComputeGoodputOracle(t *testing.T) {
	samples := []observe.RequestSample{
		{Status: 200, TTFT: 0.2, ITLp99: 0.04, Tokens: 120},
		{Status: 200, TTFT: 0.8, ITLp99: 0.04, Tokens: 100},
		{Status: 200, TTFT: 0.3, ITLp99: 0.15, Tokens: 90},
		{Status: 429},
		{Status: 500},
	}
	got := ComputeGoodput(samples, 5.0, 0.5, 0.08)
	want := observe.ComputeGoodput(samples, 5.0, 0.5, 0.08)
	if got.GoodReqs != want.GoodReqs || math.Abs(got.GoodputRPS-want.GoodputRPS) > 1e-9 || got.Rej429 != want.Rej429 {
		t.Fatalf("got %+v want %+v", got, want)
	}
}

func TestBurnRateOracle(t *testing.T) {
	if got := BurnRate(0.0144, 0.999); math.Abs(got-14.4) > 1e-6 {
		t.Fatalf("got %.4f want 14.4", got)
	}
}

func TestDiagnoseIncidentOracle(t *testing.T) {
	for _, s := range observe.FailureScenarios() {
		got := DiagnoseIncident(s)
		want := observe.DiagnoseIncident(s)
		if got != want {
			t.Fatalf("scenario %s: got %q want %q", s.Name, got, want)
		}
	}
}
