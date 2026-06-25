# Prior-Art Landscape

> Companion to [../DEFENSIVE-PUBLICATION.md](../DEFENSIVE-PUBLICATION.md) §4–§5
> and Appendix A. This file gives a fuller synthesis and an explicit honesty
> attestation.

## 1. Purpose

This defensive publication exists to establish dated public prior art for a
specific **combination** of mechanisms in a real-time voice pipeline. We therefore
state plainly what is *well-trodden* (and must be treated as known) and what is
the *candidate-novel* combination we are publishing.

## 2. Well-trodden (treat as known art)

| Area | Representative sources | Why it is known |
|---|---|---|
| Managed voice agents with provider choice | Vapi.ai, Bland.ai, Vonage AI Studio | Per-assistant STT/LLM/TTS selection is a product feature today |
| Streaming telephony transport | Twilio Media Streams, Twilio Voice Intelligence | WebSocket media + vendor transcription/analytics are standard |
| Pluggable speech engines | NVIDIA Riva | Swappable STT/TTS models behind a server |
| Implementation selection from a registry | Service Locator, Dependency Injection (GoF / enterprise patterns) | Decades-old structural pattern |
| Lazy initialization + memoization | Classic CS technique | Universally known |
| Per-operation latency metrics | OpenTelemetry spans, RED method | Standard observability practice |
| Secrets-out-of-code | 12-Factor App (factor III), HashiCorp Vault, cloud secret managers | Established discipline |
| Concrete providers | OpenAI Whisper, Deepgram Nova-2 (STT); Azure Neural TTS, ElevenLabs (TTS) | Commodity APIs |

## 3. Candidate-novel (what we publish)

The integration — not any single piece:

1. **Call-time, per-persona** selection of **all three** stages (STT + LLM + TTS)
   from an **in-process registry the operator owns** (not a managed dashboard
   feature).
2. **Lazy, memoized, bridge-resolved** credentials with a documented
   **environment-variable fall-back**, so a provider key need not reside in the
   process environment unless and until that provider is used.
3. **Per-call stateless** instance lifecycle: one instance per active call,
   destroyed on hang-up; no cross-call state.
4. A **fixed three-stage** latency event (STT-ms, brain-LLM-ms, TTS-ms) plus a
   round-trip total and token usage, purpose-built for SLA attribution across
   heterogeneous per-tenant provider stacks.

## 4. Prior-Art Delta Table

| Prior source | What it HAS | What it LACKS | What THIS adds |
|---|---|---|---|
| Vapi.ai / Bland.ai | Per-assistant provider choice (managed) | Operator-owned call-time registry; lazy in-process key bridge; fixed 3-stage event | All three under operator control in one per-call pipeline |
| Twilio Voice Intelligence | Streaming transport; vendor transcription | Per-persona swap of *all three* stages; lazy in-process keys | Operator-owned 3-stage swap + credential laziness |
| NVIDIA Riva | Pluggable STT/TTS models | Tenant-keyed selection; per-call lifecycle; combined SLA event | Tenant routing + lazy keys + lifecycle + telemetry around the engines |
| 12-Factor "config in env" | Config/secret separation principle | Laziness (env is eager/global) | First-use, memoized, bridge-resolved secrets |
| OpenTelemetry / RED | Generic per-op latency | Voice-specific fixed schema tied to persona+tokens | Domain-shaped 3-stage event for voice SLA |
| Service Locator / DI | Registry selection of an implementation | Per-call, per-persona, bridge-keyed selection | The selection policy specialized to call-time persona config |

## 5. Adoption rationale

Every well-trodden item in §2 is a deliberate building block. The publication does
not claim to invent registries, laziness, latency metrics, or speech APIs; it
fences only the *specific assembly* in §3, and it does so **defensively** so that
no one can later assert a patent on that assembly against practitioners.

## 6. Honesty Attestation

- The searches behind this document are **directional, not exhaustive**.
- **No formal freedom-to-operate (FTO) opinion** was obtained, and none is implied.
- Patentability self-ratings referenced from the source materials (US ≈ 55/100,
  Germany/EPO ≈ 42/100) reflect that the combination is **narrow** and may be held
  obvious; that is the reason for choosing defensive publication over filing.
- Named sources are cited to **ground the delta**, not to assert that the list is
  complete. If close art exists that we did not find, publishing here still serves
  its purpose: keeping the technique free to practice.
