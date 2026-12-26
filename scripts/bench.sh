#!/usr/bin/env bash
# Benchmarks static vs continuous batching on miniserve at several arrival rates. No GPU needed.
# Writes bench/results.md. Latencies are in SIMULATED seconds (server runs with -time-scale).
set -euo pipefail
cd "$(dirname "$0")/.."
SCALE=${SCALE:-10}; DUR=${DUR:-15s}; PORT=${PORT:-18080}
RATES=${RATES:-"5 10 15 25"}   # simulated requests/s (the loadgen multiplies by SCALE)
mkdir -p bin bench
go build -buildvcs=false -o bin/miniserve ./cmd/miniserve && go build -buildvcs=false -o bin/loadgen ./cmd/loadgen
out=bench/results.md
{
echo "# miniserve benchmark ($(date -u +%F)), time-scale $SCALE, duration $DUR per point"
echo
echo "Simulated 8B model on A100 roofline numbers. Rates are SIMULATED requests/s. 429s count as rejected."
echo
echo "| config         | rate/s | ok    | 429   | err   | tok/s    | TTFT p50 | TTFT p99 | ITL p50 ms | ITL p99 ms | E2E p99 |"
echo "|----------------|--------|-------|-------|-------|----------|----------|----------|---------|---------|---------|"
} > $out
for mode in static continuous; do
  for rate in $RATES; do
    ./bin/miniserve -addr :$PORT -mode $mode -time-scale $SCALE -max-queue 512 >/dev/null 2>&1 &
    pid=$!
    for i in $(seq 50); do curl -sf localhost:$PORT/healthz >/dev/null && break; sleep 0.1; done
    ./bin/loadgen -url http://localhost:$PORT -rate $rate -duration $DUR -time-scale $SCALE -label "$mode" -prompt 300 -out 100 | tee -a $out
    kill $pid; wait $pid 2>/dev/null || true
  done
done
echo; cat $out
