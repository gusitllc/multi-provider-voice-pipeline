# Figures

All figures referenced by [../DEFENSIVE-PUBLICATION.md](../DEFENSIVE-PUBLICATION.md),
collected with captions. Mermaid renders natively on GitHub.

---

## Figure 1 — System Architecture

A single voice process hosts a Pipeline Factory that builds one stateless instance
per call. Each instance resolves STT, LLM, and TTS from a registry at call time and
fetches credentials lazily through the config bridge, emitting a three-stage
telemetry event.

```mermaid
flowchart TD
    Caller([Caller / Callee]) -->|audio| TX[Transport Adapter<br/>streaming or request-response]
    TX -->|inbound audio + meta| PF[Pipeline Factory<br/>createVoicePipeline per call]
    PF --> INST[Stateless Pipeline Instance<br/>one per active call]

    subgraph Registry [Provider Registry - selected at call time]
      STT[STT providers<br/>whisper · deepgram]
      LLM[Brain LLM function<br/>injected per call]
      TTS[TTS providers<br/>azure · elevenlabs]
    end

    INST -->|transcribe| STT
    INST -->|brainFn| LLM
    INST -->|synthesize| TTS

    INST -->|lazy first-use| CB[Config Bridge<br/>resolve key + provider config]
    CB -. memoized loader, env fallback .-> INST

    INST -->|phone:round-trip<br/>sttMs · brainMs · ttsMs · totalMs| TEL[(Telemetry Sink)]
    TTS -->|usage/error| VT[(Vendor-Usage Tracker)]
    INST -->|audio out| TX --> Caller

    HANGUP([Call ends]) -->|destroy| INST
```

---

## Figure 2 — Per-Call Stateless Lifecycle (State Machine)

One instance per call moves through transcribe → think → synthesize → emit, then is
destroyed on hang-up. Stage errors are surfaced per call without affecting others.

```mermaid
stateDiagram-v2
    [*] --> Constructed: createVoicePipeline(opts)
    Constructed --> Idle: providers selected (call-time)
    Idle --> Transcribing: transcribe(audio) [lazy key resolve]
    Transcribing --> Thinking: brainFn(personaId, text)
    Thinking --> Synthesizing: synthesize(responseText)
    Synthesizing --> Emitting: capture sttMs/brainMs/ttsMs/totalMs
    Emitting --> Idle: emit phone:round-trip ; return audio
    Idle --> Destroyed: call ends -> destroy()
    Transcribing --> Error: typed stage error
    Synthesizing --> Error: typed stage error
    Error --> Idle: surfaced per-call (other calls unaffected)
    Destroyed --> [*]
```

---

## Figure 3 — Data Model (ER-style)

Entities involved in per-persona selection, lazy key resolution, and three-stage
telemetry. The pipeline instance is strictly 1:1 with a call and ephemeral.

```mermaid
erDiagram
    PERSONA ||--o| VOICE_PROFILE : "has"
    PERSONA ||--o{ CALL : "handles"
    CALL ||--|| PIPELINE_INSTANCE : "owns 1:1 (per-call)"
    PIPELINE_INSTANCE ||--o{ ROUND_TRIP_EVENT : "emits"
    PIPELINE_INSTANCE }o--|| PROVIDER_SELECTION : "resolves at call time"
    PROVIDER_SELECTION }o--|| CONFIG_BRIDGE : "key via (lazy)"
    ROUND_TRIP_EVENT ||--o| VENDOR_USAGE : "may co-emit on TTS"

    PERSONA {
        string persona_id PK
        string tenant_id
    }
    VOICE_PROFILE {
        string persona_id FK
        string azure_voice
        string elevenlabs_voice_id
        string elevenlabs_model
        float  stability
        float  similarity_boost
        float  style
    }
    PROVIDER_SELECTION {
        string stt_provider
        string tts_provider
        string llm_brain_ref
    }
    CONFIG_BRIDGE {
        string provider PK
        string api_key_ref "resolved lazily, never eager"
    }
    PIPELINE_INSTANCE {
        string call_id PK
        string persona_id FK
        int    chunks_processed
        int    total_tokens
        int    total_duration_ms
        bool   stateless "destroyed on hangup"
    }
    ROUND_TRIP_EVENT {
        string call_id FK
        int    stt_ms
        int    brain_ms
        int    tts_ms
        int    total_ms
        int    tokens_used
    }
    VENDOR_USAGE {
        string provider
        int    characters
        string voice_id
        string status
    }
```

---

## Figure 4 — Worked-Example Sequence

Two tenants, different provider stacks, one process. The diagram traces Tenant A's
turn: lazy key resolution, three timed stages, and the three-stage event.

```mermaid
sequenceDiagram
    participant TX as Transport Adapter
    participant PF as Pipeline Factory
    participant P as Pipeline Instance (Tenant A)
    participant CB as Config Bridge
    participant STT as Deepgram STT
    participant LLM as Brain LLM
    participant TTS as Azure TTS
    participant TEL as Telemetry

    TX->>PF: createVoicePipeline({personaId:"Reception-EN", sttProvider:"deepgram", ttsProvider:"azure"})
    PF-->>TX: stateless instance P (1:1 with call)
    TX->>P: processRoundTrip(inboundAudio, brainFn, meta)
    P->>CB: resolveKey("deepgram")  [first use - lazy, memoized]
    CB-->>P: tenant-A deepgram key
    P->>STT: transcribe(audio)
    STT-->>P: {text, confidence, sttMs}
    P->>LLM: brainFn("Reception-EN", text)
    LLM-->>P: {responseText, tokensUsed}
    P->>CB: resolveKey("azure")  [loader already memoized]
    CB-->>P: tenant-A azure key
    P->>TTS: synthesize(responseText)
    TTS-->>P: {audioBuffer, ttsMs}
    P->>TEL: emit phone:round-trip {sttMs, brainMs, ttsMs, totalMs, tokensUsed}
    P-->>TX: audioBuffer (mulaw)
    Note over TX,P: Call ends -> TX calls P.destroy(); counters zeroed; no cross-call state
```
