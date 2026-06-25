# Multi-Provider Voice Pipeline with Lazy Key Routing

> A real-time audio → STT → LLM → TTS voice-agent pipeline whose speech-to-text,
> language-model, and text-to-speech providers are each selected **at call time**
> from a registry, with API keys resolved **lazily** through a configuration
> bridge, per-call (stateless) lifecycle, and **three independent latency
> telemetry stages**.

---

**🛡️ Defensive Publication / Prior Art Notice**

This repository is a **Technical Defensive Publication**. It is published to
establish a **dated, public, citable record of prior art** so that the
techniques described here remain **freely practiceable by everyone** and cannot
be later monopolized by a third-party patent.

| | |
|---|---|
| **Publisher / Copyright** | Gus IT LLC (Florida, USA) |
| **Author** | Gustavo Assuncao, PhD |
| **Publication date** | 2026-06-25 |
| **Version** | 1.0 |
| **Document type** | Technical Defensive Publication (public prior art) |
| **Classification** | Public |
| **License** | AGPL-3.0-or-later (copyleft; commercial license available) |
| **Deposit** | To be assigned (IP.com / Zenodo / arXiv) — establishes a public, dated, citable prior-art record. |

![status](https://img.shields.io/badge/status-published-success)
![type](https://img.shields.io/badge/type-defensive--publication-blue)
![license](https://img.shields.io/badge/license-AGPL--3.0-green)
![prior--art](https://img.shields.io/badge/prior--art-established%202026--06--25-informational)

---

## Abstract

Production voice-agent platforms typically **hardcode** their speech-to-text
(STT) and text-to-speech (TTS) providers and read credentials from process
environment variables at start-up. Changing a provider, or serving two tenants
with different providers from one process, requires a code change or a process
restart, and forces every tenant's secrets to coexist in a single process
environment. This disclosure describes a real-time voice pipeline that removes
those constraints through a specific **combination** of mechanisms: (1) each of
the three pipeline stages (STT, brain-LLM, TTS) is resolved **at call time** by
looking up a provider in a registry keyed by a **per-persona / per-tenant**
configuration; (2) the credential for the selected provider is fetched **lazily
through a configuration bridge** at the moment of first use — never eagerly
loaded into the process environment — with a memoized loader and an
environment-variable fall-back for standalone operation; (3) each pipeline
**instance is stateless and scoped to a single live call**, constructed when the
call connects and destroyed on hang-up so no cross-call state leaks; and (4) the
pipeline emits **three independent latency measurements** (STT-ms, brain-LLM-ms,
TTS-ms) plus a round-trip total, enabling per-stage SLA attribution across
heterogeneous providers. The combination yields multi-tenant voice in which
distinct tenants run distinct provider stacks, secrets never need to live in
shared environment variables, and operators obtain stage-level latency
visibility. This document gives the architecture, the call-time resolution and
lazy-loading algorithm with pseudocode, a data model, an honest prior-art delta
against Twilio Voice Intelligence, Vapi.ai, Bland.ai, Vonage, and NVIDIA Riva,
and a clean-room reference implementation, all released as prior art.

## Why this is published

The underlying mechanism is **narrow** and **inexpensive to invent around**, but
it sits in a fast-moving area (real-time voice agents) where competitors are
actively filing. Rather than spend on a full patent of modest scope, we publish
defensively: this dated, public disclosure makes the **specific combination**
— call-time per-persona provider selection + lazy bridge-resolved keys +
per-call stateless lifecycle + three-stage telemetry — **unpatentable by
others**, preserving our and everyone's freedom to operate. We would rather the
technique be free for all than fenced by anyone.

## Table of contents

- 📄 **[DEFENSIVE-PUBLICATION.md](DEFENSIVE-PUBLICATION.md)** — the full technical whitepaper (architecture, mechanics, data model, claims, prior-art delta, evaluation).
- 📚 **[docs/PRIOR-ART.md](docs/PRIOR-ART.md)** — prior-art landscape and honesty attestation.
- 🖼️ **[docs/FIGURES.md](docs/FIGURES.md)** — all figures with captions.
- 🚀 **[docs/OPEN-SOURCE-APP.md](docs/OPEN-SOURCE-APP.md)** — the planned open-source reference app + deployment sketch.
- 🧪 **[src/](src/)** — clean-room illustrative reference implementation ([src/README.md](src/README.md)).
- 📜 **[LICENSE](LICENSE)** · **[NOTICE](NOTICE)** · **[CITATION.cff](CITATION.cff)**

## Planned open-source app

This publication is intended to seed a small open-source reference application —
a deployable multi-tenant voice gateway demonstrating call-time lazy key routing
end to end. See **[docs/OPEN-SOURCE-APP.md](docs/OPEN-SOURCE-APP.md)** for the
plan and a generic Kubernetes/AKS deployment sketch.

## License & citation

Licensed under **AGPL-3.0-or-later** (see [LICENSE](LICENSE)); attribution and the
defensive-publication statement are in [NOTICE](NOTICE). To cite, use
[CITATION.cff](CITATION.cff):

> Assuncao, Gustavo (2026). *Multi-Provider Voice Pipeline with Lazy Key Routing*
> — Technical Defensive Publication, Version 1.0. Gus IT LLC.

---

© 2026 Gus IT LLC (Florida, USA). Released as public prior art under AGPL-3.0-or-later.
