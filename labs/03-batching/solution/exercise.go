// Package exercise is the reference solution. Try the exercise first.
package exercise

type Job struct{ Arrival, Tokens int }

func ContinuousFinish(jobs []Job, slots int) []int {
	fin := make([]int, len(jobs))
	left := make([]int, len(jobs))
	for i, j := range jobs {
		left[i] = j.Tokens
	}
	var running, waiting []int
	next, done := 0, 0
	for t := 0; done < len(jobs); {
		for next < len(jobs) && jobs[next].Arrival <= t { // jobs assumed sorted by arrival
			waiting = append(waiting, next)
			next++
		}
		for len(waiting) > 0 && len(running) < slots {
			running = append(running, waiting[0])
			waiting = waiting[1:]
		}
		if len(running) == 0 {
			t = jobs[next].Arrival
			continue
		}
		t++
		keep := running[:0]
		for _, id := range running {
			left[id]--
			if left[id] == 0 {
				fin[id] = t
				done++
			} else {
				keep = append(keep, id)
			}
		}
		running = keep
	}
	return fin
}

func StaticFinish(jobs []Job, slots int) []int {
	fin := make([]int, len(jobs))
	t := 0
	for i := 0; i < len(jobs); {
		t = max(t, jobs[i].Arrival)
		var batch []int
		for i < len(jobs) && len(batch) < slots && jobs[i].Arrival <= t {
			batch = append(batch, i)
			i++
		}
		longest := 0
		for _, id := range batch {
			longest = max(longest, jobs[id].Tokens)
		}
		t += longest
		for _, id := range batch {
			fin[id] = t
		}
	}
	return fin
}
