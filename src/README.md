# Reference Implementation (illustrative, clean-room)

This directory contains a **clean-room, illustrative** reference implementation of
the combination described in
[../DEFENSIVE-PUBLICATION.md](../DEFENSIVE-PUBLICATION.md). It exists to **reduce
the invention to practice** for the prior-art record and to seed the planned
open-source app ([../docs/OPEN-SOURCE-APP.md](../docs/OPEN-SOURCE-APP.md)).

> ⚠️ **This is not production code.** It contains no secrets, no network calls, no
> internal hostnames/clusters/namespaces, and no proprietary source. Providers are
> offline **stubs**. It is written from the published description, not copied from
> any internal codebase.

## Files

| File | Demonstrates | Requirements |
|---|---|---|
| `config-bridge.js` | Lazy, memoized credential resolver with env fall-back | R3, R4, R11 |
| `provider-registry.js` | STT and TTS providers as interchangeable registry entries, looked up at call time (the LLM/brain stage is injected per call as `brainFn`, equally swappable — see Claim 15) | R1 |
| `voice-pipeline.js` | `createVoicePipeline` — stateless per-call instance, 3-stage timing, typed errors, `destroy()` | R5–R9 |
| `demo.js` | Runnable self-check (two personas, two provider stacks, assertions) | R1, R2, R4, R5–R8 |

## How to run

Requires Node.js 18+ (uses `node:assert`, `node:buffer`-style globals; no
third-party dependencies).

```bash
node src/demo.js
```

Expected: a list of `PASS` lines and `ALL CHECKS PASSED` (exit code 0).

## What the self-check proves

- **Call-time per-persona selection (R1/R2):** two pipelines in one process use
  *different* STT/TTS providers, chosen at construction from the persona's config.
- **Lazy + memoized credentials (R3/R4):** the bridge loader is built at most once;
  keys are fetched per tenant only when a provider is used; an env fall-back path
  works with no bridge fetcher present.
- **Three-stage telemetry (R7/R8):** every turn emits one `phone:round-trip` event
  carrying independent `sttMs`, `brainMs`, `ttsMs`, and `totalMs`.
- **Per-call stateless lifecycle (R5/R6):** after `destroy()`, counters reset and
  the instance rejects further use.

## Mapping to the whitepaper

See [../DEFENSIVE-PUBLICATION.md](../DEFENSIVE-PUBLICATION.md) §7 (Detailed
Mechanics), §9 (Enablement), and Appendix C (Reference-Implementation Index).
