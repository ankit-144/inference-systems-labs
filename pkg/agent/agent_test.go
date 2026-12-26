package agent

import "testing"

func TestCrashAndResumeZeroDuplicates(t *testing.T) {
	r := SimulateCrashAndResume(25, 18)
	if r.ReplayedSteps != 18 || r.FreshModelCalls != 25 || r.DuplicateTools != 0 {
		t.Fatalf("unexpected crash/resume result: %+v", r)
	}
}

func TestSplitBrainFencingBlocksAllStaleWrites(t *testing.T) {
	noFence := SimulateSplitBrain(42, 100, false)
	withFence := SimulateSplitBrain(42, 100, true)
	if noFence.StaleWritten != 100 {
		t.Fatalf("without fencing expected 100 stale writes, got %+v", noFence)
	}
	if withFence.StaleWritten != 0 || withFence.StaleBlocked != 100 {
		t.Fatalf("with fencing expected 0 written / 100 blocked, got %+v", withFence)
	}
}

func TestFairQueueProtectsInteractiveTenant(t *testing.T) {
	fifo := SimulateTenantQueue(false, 2)
	fair := SimulateTenantQueue(true, 2)
	if !(fair.InteractiveAvgWt < fifo.InteractiveAvgWt/2) {
		t.Fatalf("expected fair queue to slash interactive wait: fifo=%+v fair=%+v", fifo, fair)
	}
}

func TestLeaseLifecycleAndRenewal(t *testing.T) {
	ls := NewLeaseStore()
	l1, ok := ls.Acquire("r1", "w1", 0, 10)
	if !ok || l1.Token != 1 {
		t.Fatalf("initial acquire failed: %+v %v", l1, ok)
	}
	if _, ok := ls.Acquire("r1", "w2", 5, 10); ok {
		t.Fatal("w2 should not steal active lease")
	}
	if !ls.Renew("r1", "w1", l1.Token, 5, 10) {
		t.Fatal("w1 renew failed")
	}
	l2, ok := ls.Acquire("r1", "w2", 16, 10)
	if !ok || l2.Token <= l1.Token {
		t.Fatalf("w2 acquire after expiry failed: %+v %v", l2, ok)
	}
	if ls.ValidateFence("r1", l1.Token) {
		t.Fatal("stale token l1 must fail fencing validation")
	}
	if !ls.ValidateFence("r1", l2.Token) {
		t.Fatal("active token l2 must pass fencing validation")
	}
}
