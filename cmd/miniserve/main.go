// miniserve: the capstone inference server (fake model, real scheduler). See labs/12-capstone-miniserve.
package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"inferencelabs/internal/miniserve"
)

func main() {
	cfg := miniserve.DefaultConfig()
	addr := flag.String("addr", ":8080", "listen address")
	mode := flag.String("mode", "continuous", "continuous | static")
	flag.IntVar(&cfg.MaxSeqs, "max-seqs", cfg.MaxSeqs, "batch slots")
	flag.IntVar(&cfg.MaxQueue, "max-queue", cfg.MaxQueue, "waiting requests before 429")
	flag.IntVar(&cfg.TokenBudget, "token-budget", cfg.TokenBudget, "tokens per step (0 = unlimited prefill)")
	flag.IntVar(&cfg.KVBlocks, "kv-blocks", cfg.KVBlocks, "KV blocks")
	flag.Float64Var(&cfg.TimeScale, "time-scale", cfg.TimeScale, "run simulated GPU time this many times faster than real time")
	flag.Parse()
	cfg.Mode = miniserve.Mode(*mode)
	eng := miniserve.NewEngine(cfg)
	srv := &http.Server{Addr: *addr, Handler: eng.Handler()}
	go func() {
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
		<-sig
		log.Println("draining...")
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		eng.Shutdown(ctx)
		srv.Shutdown(ctx)
	}()
	log.Printf("miniserve %s on %s (max-seqs=%d max-queue=%d kv-blocks=%d time-scale=%g)", cfg.Mode, *addr, cfg.MaxSeqs, cfg.MaxQueue, cfg.KVBlocks, cfg.TimeScale)
	if err := srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
