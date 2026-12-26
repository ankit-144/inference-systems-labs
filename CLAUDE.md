# Working in this repo

- Go 1.25+, no external dependencies, no GPU, no Docker. `GOFLAGS=-buildvcs=false` is set by the Makefile.
- `make test` must pass before and after any change. `make solution CH=NN` must pass for every chapter with an exercise.
- Simulators are deterministic (seeded); keep them that way so README numbers stay reproducible. If you change `pkg/model` or `pkg/sim`,
  rerun `make all-labs` and update the measured tables in the chapter READMEs.
- Do not invent paper claims or numbers: cite arXiv IDs, say "verify" when unsure.
- New chapter = `labs/NN-name/{README.md,main.go,exercise/,solution/}`, a row in ROADMAP.md and README.md.
