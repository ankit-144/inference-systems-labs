// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=06
package exercise

// Plan builds one iteration of a chunked-prefill scheduler (Sarathi-Serve style).
//
//	budget            max tokens the step may process
//	decoding          number of sequences ready to decode (each needs exactly 1 token)
//	prefillRemaining  prompt tokens still to process for each waiting/partial sequence, in FIFO order
//
// Rules: decodes are scheduled first (never starve running users) and are capped by the budget. Leftover
// budget is handed to prefillRemaining in order, each getting min(its remaining, leftover). Returns the
// number of decodes scheduled and the chunk size given to each prefill sequence (same length as the input,
// zeros allowed).
//
// TODO: implement.
func Plan(budget, decoding int, prefillRemaining []int) (decodes int, chunks []int) {
	return 0, make([]int, len(prefillRemaining))
}
