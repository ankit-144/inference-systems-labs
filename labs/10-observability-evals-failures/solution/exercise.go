package exercise

import "inferencelabs/pkg/observe"

func ComputeGoodput(samples []observe.RequestSample, durationSec, ttftSLO, itlSLO float64) observe.GoodputStats {
	return observe.ComputeGoodput(samples, durationSec, ttftSLO, itlSLO)
}

func BurnRate(errorRate, sloTarget float64) float64 {
	return observe.BurnRate(errorRate, sloTarget)
}

func DiagnoseIncident(m observe.MetricSnapshot) string {
	return observe.DiagnoseIncident(m)
}
