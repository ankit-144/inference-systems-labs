// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=10
package exercise

import "inferencelabs/pkg/observe"

// ComputeGoodput counts requests with Status==200 AND TTFT<=ttftSLO AND ITLp99<=itlSLO.
func ComputeGoodput(samples []observe.RequestSample, durationSec, ttftSLO, itlSLO float64) observe.GoodputStats {
	return observe.GoodputStats{} // TODO
}

// BurnRate returns errorRate / (1 - sloTarget).
func BurnRate(errorRate, sloTarget float64) float64 {
	return 0 // TODO
}

// DiagnoseIncident returns the root-cause label matching pkg/observe.DiagnoseIncident.
func DiagnoseIncident(m observe.MetricSnapshot) string {
	return "" // TODO
}
