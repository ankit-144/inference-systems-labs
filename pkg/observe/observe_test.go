package observe

import (
	"math"
	"testing"
)

func TestComputeGoodput(t *testing.T) {
	samples := []RequestSample{
		{Status: 200, TTFT: 0.2, ITLp99: 0.03, Tokens: 100},
		{Status: 200, TTFT: 0.9, ITLp99: 0.03, Tokens: 100}, // fails TTFT
		{Status: 200, TTFT: 0.2, ITLp99: 0.20, Tokens: 100}, // fails ITL
		{Status: 429},
	}
	g := ComputeGoodput(samples, 2.0, 0.5, 0.08)
	if g.GoodReqs != 1 || g.OKReqs != 3 || g.Rej429 != 1 {
		t.Fatalf("unexpected counts: %+v", g)
	}
	if math.Abs(g.GoodputRPS-0.5) > 1e-9 || math.Abs(g.RawRPS-1.5) > 1e-9 {
		t.Fatalf("unexpected rps: %+v", g)
	}
	if math.Abs(g.GoodputRatio-0.25) > 1e-9 {
		t.Fatalf("unexpected ratio: %+v", g)
	}
}

func TestBurnRateAndAlert(t *testing.T) {
	if br := BurnRate(0.01, 0.99); math.Abs(br-1.0) > 1e-9 {
		t.Fatalf("expected burn rate 1.0, got %v", br)
	}
	if st := MultiWindowAlert(0.015, 0.015, 0.999); st != AlertPage {
		t.Fatalf("expected page for 15x burn, got %v", st)
	}
	if st := MultiWindowAlert(0.0005, 0.0005, 0.999); st != AlertOK {
		t.Fatalf("expected ok, got %v", st)
	}
}

func TestFailureScenariosDiagnosed(t *testing.T) {
	for _, s := range FailureScenarios() {
		got := DiagnoseIncident(s)
		want := s.Name
		if want == "healthy-baseline" {
			want = "healthy"
		}
		if got != want {
			t.Fatalf("scenario %s diagnosed as %s", s.Name, got)
		}
	}
}

func TestEvalGateCatchesSilentDrift(t *testing.T) {
	base := make([]EvalItem, 100)
	cand := make([]EvalItem, 100)
	for i := 0; i < 100; i++ {
		base[i] = EvalItem{Passed: i < 92, KLDiff: 0}
		cand[i] = EvalItem{Passed: i < 61, KLDiff: 0.42}
	}
	dec := EvalGate(base, cand, 85, 2.0, 0.1)
	if dec.Verdict != "ROLLBACK" || len(dec.Reasons) < 2 {
		t.Fatalf("expected ROLLBACK with multiple reasons, got %+v", dec)
	}
}
