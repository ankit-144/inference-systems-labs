//go:build exercise

package exercise

import (
	"reflect"
	"testing"
)

func TestContinuousHandCases(t *testing.T) {
	// 2 slots. A(0,4) B(0,2) C(0,2): A,B start at 0; B ends at 2; C takes B's slot at 2, ends at 4; A ends at 4.
	jobs := []Job{{0, 4}, {0, 2}, {0, 2}}
	if got, want := ContinuousFinish(jobs, 2), []int{4, 2, 4}; !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
	// idle gap: second job arrives after the first is done.
	if got, want := ContinuousFinish([]Job{{0, 3}, {10, 2}}, 1), []int{3, 12}; !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestStaticHandCases(t *testing.T) {
	// Same jobs, static: A,B run together until A finishes at 4 (B waits with a dead slot), C runs 4..6.
	jobs := []Job{{0, 4}, {0, 2}, {0, 2}}
	if got, want := StaticFinish(jobs, 2), []int{4, 4, 6}; !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestContinuousNeverWorseThanStatic(t *testing.T) {
	jobs := []Job{{0, 9}, {0, 1}, {1, 1}, {2, 1}, {2, 7}, {3, 2}, {5, 1}, {6, 6}}
	c, s := ContinuousFinish(jobs, 3), StaticFinish(jobs, 3)
	sumC, sumS := 0, 0
	for i := range jobs {
		sumC += c[i] - jobs[i].Arrival
		sumS += s[i] - jobs[i].Arrival
	}
	if sumC > sumS {
		t.Fatalf("continuous total latency %d > static %d", sumC, sumS)
	}
}
