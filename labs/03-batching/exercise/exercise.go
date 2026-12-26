// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=03
package exercise

// Job is a request that needs `Tokens` decode steps and arrives at time `Arrival` (in steps).
type Job struct{ Arrival, Tokens int }

// ContinuousFinish simulates iteration-level scheduling with `slots` batch slots and returns, per job,
// the step at which it finishes. Time is counted in steps; one step produces one token for every running
// job. A job that arrives at time t can run in the step that STARTS at time t (steps start at integer
// times); it finishes at (start step + Tokens). FIFO admission; a slot freed at the end of a step is
// reusable by a waiting job in the next step.
//
// TODO: implement.
func ContinuousFinish(jobs []Job, slots int) []int { return make([]int, len(jobs)) }

// StaticFinish does the same with static batching: take up to `slots` waiting jobs when the engine is
// idle, run them until the LONGEST one finishes (all report that same finish time), then repeat.
//
// TODO: implement.
func StaticFinish(jobs []Job, slots int) []int { return make([]int, len(jobs)) }
