# Inference systems labs. `make help` lists targets. Everything runs on a laptop CPU; no GPU, no Docker.
SHELL := /bin/bash
CH ?= 01
LAB_DIR := $(firstword $(wildcard labs/$(CH)-*))
GOFLAGS := -buildvcs=false
export GOFLAGS

.PHONY: help check test lab exercise solution vet build serve bench loadtest site-dev site-build site-check all-labs

help: ## Show this help
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

check: test ## Tests plus every reference solution against its oracle
	go test -tags exercise ./labs/*/solution

test: ## Run every oracle test (packages, labs, capstone) with the race detector
	go test -race ./pkg/... ./internal/...

vet: ## go vet everything
	go vet ./...

lab: ## Run a chapter's experiment:  make lab CH=03
	@test -n "$(LAB_DIR)" || (echo "no runnable lab $(CH) (see ROADMAP.md for status)"; exit 1)
	go run ./$(LAB_DIR)

all-labs: ## Run every built experiment in order
	@for d in labs/0* labs/10-* labs/11-*; do echo; echo "######## $$d"; go run ./$$d || exit 1; done

exercise: ## Run YOUR solution's oracle (fails until you implement it):  make exercise CH=04
	@test -d "$(LAB_DIR)/exercise" || (echo "chapter $(CH) has no exercise"; exit 1)
	go test -tags exercise -v ./$(LAB_DIR)/exercise

solution: ## Check the reference solution passes the same oracle:  make solution CH=04
	go test -tags exercise ./$(LAB_DIR)/solution

build: ## Build the capstone binaries into bin/
	@mkdir -p bin
	go build -o bin/miniserve ./cmd/miniserve
	go build -o bin/loadgen ./cmd/loadgen

serve: build ## Run the capstone server (Ctrl-C drains gracefully):  make serve MODE=continuous SCALE=10
	./bin/miniserve -addr :8080 -mode $(or $(MODE),continuous) -time-scale $(or $(SCALE),10)

loadtest: build ## Open-loop load against a running `make serve`:  make loadtest RATE=10
	./bin/loadgen -rate $(or $(RATE),10) -time-scale $(or $(SCALE),10) -duration 20s -label run

bench: ## Static vs continuous benchmark sweep -> bench/results.md
	scripts/bench.sh

site-dev: ## Start the interactive learning site dev server
	cd site && npm run dev

site-build: ## Build the static offline learning site into site/dist
	cd site && npm run build

site-check: ## Typecheck, test, build, and smoke-check the learning site
	cd site && npm run typecheck && npm test && npm run build
