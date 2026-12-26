// Package exercise is the reference solution. Try the exercise first.
package exercise

func Plan(budget, decoding int, prefillRemaining []int) (int, []int) {
	d := min(budget, decoding)
	left := budget - d
	chunks := make([]int, len(prefillRemaining))
	for i, r := range prefillRemaining {
		chunks[i] = min(r, left)
		left -= chunks[i]
	}
	return d, chunks
}
