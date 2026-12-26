// Lab 02: a toy transformer with a real KV cache. Same tokens with and without the cache; very different cost.
package main

import (
	"fmt"
	"reflect"

	"inferencelabs/pkg/model"
	"inferencelabs/pkg/toy"
)

func main() {
	prompt := []int{3, 14, 15, 9, 2, 6, 5, 35}
	fmt.Println("toy model: 1 layer, 1 head, dim 16, vocab 50")
	fmt.Println(" gen tokens | cached ops | naive ops | ratio | outputs equal | cache bytes (fp16)")
	for _, n := range []int{8, 32, 128, 256} {
		a := toy.New(1, 50, 16)
		out1, cache := a.GenerateCached(prompt, n)
		b := toy.New(1, 50, 16)
		out2 := b.GenerateNaive(prompt, n)
		fmt.Printf(" %10d | %10d | %9d | %5.1fx | %13v | %d\n", n, a.Ops, b.Ops, float64(b.Ops)/float64(a.Ops), reflect.DeepEqual(out1, out2), cache.Bytes())
	}
	fmt.Println("\nThe cache turns O(n^2) projection work into O(n) at the price of memory that grows with every token.")
	fmt.Println("\nWhat that memory costs for a real model (fp16 KV):")
	for _, c := range []model.Config{model.Llama8B, model.Llama70B} {
		fmt.Printf("  %-16s %4.0f KiB/token   %6.2f GiB for one 8k-token conversation   x32 users = %.0f GiB\n", c.Name,
			c.KVBytesPerToken()/1024, 8192*c.KVBytesPerToken()/(1<<30), 32*8192*c.KVBytesPerToken()/(1<<30))
	}
	noGQA := model.Llama8B
	noGQA.KVHeads = 32
	fmt.Printf("\nWithout GQA (32 KV heads instead of 8) the 8B cache would be %.0f KiB/token, 4x larger.\n", noGQA.KVBytesPerToken()/1024)
	q := model.Llama8B
	q.BytesPerKV = 1
	fmt.Printf("With an fp8 KV cache: %.0f KiB/token.\n", q.KVBytesPerToken()/1024)
}
