// Package observe models LLM serving SLOs, goodput, multi-window burn-rate alerts,
// failure-injection diagnostic signatures, and deterministic canary eval gates.
package observe

import (
	"fmt"
	"math"
)

// RequestSample captures one completed or rejected request from a load generator or proxy log.
type RequestSample struct {
	Status int // 200 ok, 429 rate-limited, 5xx error
	TTFT   float64
	ITLp99 float64
	E2E    float64
	Tokens int
}

// GoodputStats contrasts raw throughput with SLO-compliant request throughput (goodput).
type GoodputStats struct {
	TotalReqs      int
	OKReqs         int
	Rej429         int
	ErrReqs        int
	RawRPS         float64
	RawTokPerSec   float64
	GoodReqs       int
	GoodputRPS     float64
	GoodputRatio   float64 // GoodReqs / TotalReqs
	TTFTCompliance float64 // fraction of 200 OK reqs meeting TTFT SLO
	ITLCompliance  float64 // fraction of 200 OK reqs meeting ITL SLO
}

// ComputeGoodput counts requests that succeeded (HTTP 200) AND met both TTFT and ITL SLOs.
func ComputeGoodput(samples []RequestSample, durationSec, ttftSLO, itlSLO float64) GoodputStats {
	if durationSec <= 0 {
		durationSec = 1
	}
	st := GoodputStats{TotalReqs: len(samples)}
	okToks, ttftOK, itlOK := 0, 0, 0
	for _, s := range samples {
		switch {
		case s.Status == 429:
			st.Rej429++
		case s.Status != 200:
			st.ErrReqs++
		default:
			st.OKReqs++
			okToks += s.Tokens
			tOK := ttftSLO <= 0 || s.TTFT <= ttftSLO
			iOK := itlSLO <= 0 || s.ITLp99 <= itlSLO
			if tOK {
				ttftOK++
			}
			if iOK {
				itlOK++
			}
			if tOK && iOK {
				st.GoodReqs++
			}
		}
	}
	st.RawRPS = float64(st.OKReqs) / durationSec
	st.RawTokPerSec = float64(okToks) / durationSec
	st.GoodputRPS = float64(st.GoodReqs) / durationSec
	if st.TotalReqs > 0 {
		st.GoodputRatio = float64(st.GoodReqs) / float64(st.TotalReqs)
	}
	if st.OKReqs > 0 {
		st.TTFTCompliance = float64(ttftOK) / float64(st.OKReqs)
		st.ITLCompliance = float64(itlOK) / float64(st.OKReqs)
	}
	return st
}

// BurnRate computes how fast an error budget is being consumed: observedErrorRate / (1 - sloTarget).
// A burn rate of 1.0 exhausts the entire error budget exactly at the end of the SLO window (e.g. 30 days).
func BurnRate(errorRate, sloTarget float64) float64 {
	budget := 1 - sloTarget
	if budget <= 0 {
		if errorRate > 0 {
			return math.Inf(1)
		}
		return 0
	}
	return errorRate / budget
}

// AlertState represents Google SRE multi-window, multi-burn-rate alert severity.
type AlertState string

const (
	AlertOK     AlertState = "ok"
	AlertTicket AlertState = "ticket"
	AlertPage   AlertState = "page"
)

// MultiWindowAlert pages on fast burn (14.4x in both 5m and 1h) and tickets on slow burn (3x).
func MultiWindowAlert(err5m, err1h, sloTarget float64) AlertState {
	b5 := BurnRate(err5m, sloTarget)
	b1h := BurnRate(err1h, sloTarget)
	if b5 >= 14.4 && b1h >= 14.4 {
		return AlertPage
	}
	if b5 >= 6 && b1h >= 6 {
		return AlertPage
	}
	if b1h >= 3 {
		return AlertTicket
	}
	return AlertOK
}

// MetricSnapshot summarizes the diagnostic telemetry of an LLM serving cluster.
type MetricSnapshot struct {
	Name          string
	TokPerSec     float64
	TTFTp99Ms     float64
	ITLp99Ms      float64
	KVUtilPct     float64
	PreemptPerMin float64
	Rate429Pct    float64
	EvalPassPct   float64
	DashboardRed  bool
}

// DiagnoseIncident classifies the failure mode from metrics alone.
func DiagnoseIncident(m MetricSnapshot) string {
	switch {
	case m.Rate429Pct >= 20:
		return "retry-storm-429"
	case m.PreemptPerMin >= 15 && m.KVUtilPct >= 85:
		return "kv-exhaustion-preemption-storm"
	case m.ITLp99Ms >= 200 && m.TokPerSec >= 900 && m.KVUtilPct < 85:
		return "long-prompt-itl-stall"
	case m.EvalPassPct < 80 && !m.DashboardRed:
		return "silent-quality-drift"
	default:
		return "healthy"
	}
}

// FailureScenarios returns 5 deterministic serving telemetry snapshots for drill/triage practice.
func FailureScenarios() []MetricSnapshot {
	return []MetricSnapshot{
		{Name: "healthy-baseline", TokPerSec: 1520, TTFTp99Ms: 380, ITLp99Ms: 42, KVUtilPct: 62, PreemptPerMin: 0.2, Rate429Pct: 0.4, EvalPassPct: 92.0, DashboardRed: false},
		{Name: "kv-exhaustion-preemption-storm", TokPerSec: 940, TTFTp99Ms: 6200, ITLp99Ms: 95, KVUtilPct: 96, PreemptPerMin: 48.0, Rate429Pct: 4.5, EvalPassPct: 92.0, DashboardRed: true},
		{Name: "long-prompt-itl-stall", TokPerSec: 1120, TTFTp99Ms: 4100, ITLp99Ms: 736, KVUtilPct: 68, PreemptPerMin: 0.5, Rate429Pct: 1.0, EvalPassPct: 92.0, DashboardRed: true},
		{Name: "retry-storm-429", TokPerSec: 1680, TTFTp99Ms: 9800, ITLp99Ms: 68, KVUtilPct: 81, PreemptPerMin: 3.1, Rate429Pct: 47.2, EvalPassPct: 91.5, DashboardRed: true},
		{Name: "silent-quality-drift", TokPerSec: 2890, TTFTp99Ms: 190, ITLp99Ms: 24, KVUtilPct: 41, PreemptPerMin: 0.0, Rate429Pct: 0.0, EvalPassPct: 61.0, DashboardRed: false},
	}
}

// EvalItem is one golden prompt's evaluation outcome.
type EvalItem struct {
	ID      string
	Passed  bool
	TokenF1 float64
	KLDiff  float64 // KL divergence from fp16 baseline logits
}

// GateDecision is the canary rollout verdict.
type GateDecision struct {
	Verdict      string // "PROMOTE" or "ROLLBACK"
	BasePassPct  float64
	CandPassPct  float64
	MeanKLDiff   float64
	Reasons      []string
}

// EvalGate compares candidate model/engine evals against baseline and blocks silent quality regressions.
func EvalGate(baseline, candidate []EvalItem, minPassPct, maxDropPct, maxKL float64) GateDecision {
	bPass := 0
	for _, x := range baseline {
		if x.Passed {
			bPass++
		}
	}
	cPass := 0
	klSum := 0.0
	for _, x := range candidate {
		if x.Passed {
			cPass++
		}
		klSum += x.KLDiff
	}
	bPct := 100 * float64(bPass) / max(1, float64(len(baseline)))
	cPct := 100 * float64(cPass) / max(1, float64(len(candidate)))
	meanKL := klSum / max(1, float64(len(candidate)))
	var reasons []string
	if cPct < minPassPct {
		reasons = append(reasons, fmt.Sprintf("pass rate %.1f%% < floor %.1f%%", cPct, minPassPct))
	}
	if bPct-cPct > maxDropPct {
		reasons = append(reasons, fmt.Sprintf("pass drop %.1f pp > max %.1f pp", bPct-cPct, maxDropPct))
	}
	if maxKL > 0 && meanKL > maxKL {
		reasons = append(reasons, fmt.Sprintf("mean KL %.3f > max %.3f", meanKL, maxKL))
	}
	verdict := "PROMOTE"
	if len(reasons) > 0 {
		verdict = "ROLLBACK"
	}
	return GateDecision{
		Verdict:     verdict,
		BasePassPct: bPct,
		CandPassPct: cPct,
		MeanKLDiff:  meanKL,
		Reasons:     reasons,
	}
}
