// Lab 11: Durable agent runtime (event log replay, leases + fencing tokens, idempotent tools, fair queues).
package main

import (
	"fmt"

	"inferencelabs/pkg/agent"
)

func main() {
	fmt.Println("== 1. Crash-and-resume of a 25-step agent run (worker-1 dies after step 18) ==")
	cr := agent.SimulateCrashAndResume(25, 18)
	fmt.Printf("total_steps=%d  replayed_from_log=%d  fresh_model_calls=%d  tool_execs=%d  duplicate_side_effects=%d\n",
		cr.TotalSteps, cr.ReplayedSteps, cr.FreshModelCalls, cr.ToolExecutions, cr.DuplicateTools)

	fmt.Println("\n== 2. GC-pause split-brain across 100 seeded trials (worker-1 wakes after lease expiry) ==")
	fmt.Printf("%-18s %8s %14s %14s %14s\n", "mode", "trials", "stale attempts", "stale written", "stale blocked")
	for _, useF := range []bool{false, true} {
		label := "no fencing"
		if useF {
			label = "fencing token"
		}
		r := agent.SimulateSplitBrain(42, 100, useF)
		fmt.Printf("%-18s %8d %14d %14d %14d\n", label, r.Trials, r.StaleAttempt, r.StaleWritten, r.StaleBlocked)
	}

	fmt.Println("\n== 3. Noisy-neighbor scheduling (40 noisy jobs + 10 interactive jobs, 2 workers) ==")
	fmt.Printf("%-12s %18s %18s %14s %14s\n", "policy", "interactive avg", "interactive max", "noisy avg", "noisy max")
	for _, fair := range []bool{false, true} {
		r := agent.SimulateTenantQueue(fair, 2)
		fmt.Printf("%-12s %18.1f %18d %14.1f %14d\n",
			r.Policy, r.InteractiveAvgWt, r.InteractiveMaxWt, r.NoisyAvgWt, r.NoisyMaxWt)
	}
	fmt.Println("\nTakeaway: leases alone prevent accidental overlap only if clocks never stall; fencing tokens enforced by storage stop zombie writes, and durable event logs + idempotency keys make crashes cheap and safe.")
}
