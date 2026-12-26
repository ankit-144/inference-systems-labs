# Opportunities for a systems-side transition

Compensation and job-opening specifics change quickly and I cannot verify them from here, so this file has no salary figures and no
claims that a particular company is hiring right now. Use it as a search map; check each source yourself.

## Role families that fit "systems, not model research"

| Role title (search terms) | What the work is | Fit with your background | Chapters that matter |
|---|---|---|---|
| Inference engineer, LLM serving engineer, "model serving", "inference platform" | Scheduler, batching, KV memory, kernels integration, latency/cost | Strong if you show scheduler/queueing depth and basic GPU literacy | 01 to 07, 12 |
| ML platform / ML infrastructure engineer | Training and serving platforms, orchestration (Kubernetes, Ray), feature/model registries, GPU scheduling, cost | Very strong for a backend engineer with distributed systems depth | 08 to 10 |
| AI infrastructure / GPU cluster / capacity engineer | Fleet scheduling, autoscaling, utilisation, reliability | Strong (capacity planning, multi-DC) | 09, 10 |
| Agent infrastructure / agent platform / "workflow" engineer | Durable agent runs, tools sandboxing, queues, evals, observability | Very strong (queues, leases, KV store, reliability) | 11, 10 |
| Applied AI backend engineer (product teams) | Build LLM features: RAG, tool calling, streaming APIs, cost control | Easiest entry; then move deeper | 05, 10, 11 |
| Developer-productivity / AI tooling infra | Internal LLM gateways, eval harnesses, prompt/versioning | Strong | 09, 10 |

Your title at a company may be "Software Engineer, Infrastructure" with inference as the team; read the team description, not the title.

## Where to look (verify current status)

- **Model labs and AI-native companies** with serving, "inference", "ML systems" or "platform" teams: check careers pages directly.
- **Inference platform and model-hosting companies** (companies whose product is serving open models): their engineering blogs are also the best free curriculum.
- **Big tech ML platform teams** (cloud AI services, internal ML infra): bigger, more structured, often accept strong generalist backend engineers.
- **Fintech and large Indian product companies with internal AI platforms** (you know this world): often the lowest-friction route to ML-platform or LLM-gateway work.
- **Hardware and compiler/runtime companies**: more kernel-heavy; a stretch without GPU experience.

Boards and search habits: company careers pages, LinkedIn with the title strings above, Hacker News "Who is hiring" threads, and the Discord/Slack
communities of vLLM, SGLang and similar projects, where maintainers and hiring managers are visible.

## The most effective moves, in order

1. **Ship the capstone with a benchmark write-up** (use `labs/12-capstone-miniserve/WRITEUP_TEMPLATE.md`) and publish it. Two extensions from its menu (prefix cache + router) make it stand out.
2. **Contribute to an open-source serving project** you already have a checkout of (`~/dev/sglang`) or vLLM: begin with docs, tests, small scheduler or metrics fixes,
   or reproducing and triaging issues. A merged PR in a serving engine is worth more than a certificate. Read CONTRIBUTING files and issue labels such as "good first issue".
3. **Reproduce one paper result at small scale** and write it up: for example, chunked-prefill ITL stalls or prefix-cache hit rates on a real chat trace.
4. **Rewrite your resume bullets** in serving language: tail latency, capacity, cost, failure handling, with numbers. Include "built a mini LLM inference server (continuous
   batching, paged KV, backpressure)".
5. **Target adjacent roles first** (ML platform, LLM gateway, agent infra) where your current experience is directly valued, and move toward core inference from inside.
6. **Rent a GPU for one weekend** (any cloud) to run vLLM or SGLang with a small model and compare real behaviour to the simulator. Cheap and makes interviews far stronger.
   Do not skip this: it converts "I simulated it" to "I measured it".

## Compensation (what I can and cannot say)

I do not have verified, current numbers. Public sources to check: Levels.fyi, Glassdoor, offer-sharing communities, and the pay-range disclosures required in many job
postings. Compare same-level roles across your current company, ML platform teams and inference teams; pay for inference specialists is generally reported as at or above
general backend pay at the same level, but treat that as a hypothesis to test with real data, not a fact.
