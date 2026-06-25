# Planned Open-Source Reference App

> The defensive-publication program aims to ship **one small open-source reference
> app per article**. This document sketches the app for *Multi-Provider Voice
> Pipeline with Lazy Key Routing*. It contains **no internal cluster, namespace,
> registry, hostname, or tenant identifiers** — all deployment values are generic
> placeholders.

## 1. What it does

A minimal, self-hostable **multi-tenant voice gateway** that demonstrates the
published combination end to end:

- Accepts a voice turn (audio in → audio out) for a named **persona**.
- Selects STT, LLM, and TTS providers **at call time** from a registry, per the
  persona's configuration.
- Resolves each provider's credential **lazily** through a config bridge, with an
  environment-variable fall-back for standalone runs.
- Builds a **stateless instance per call**, destroyed on hang-up.
- Emits a **three-stage latency event** (STT-ms, brain-LLM-ms, TTS-ms + total) to
  a telemetry sink, and exposes a tiny per-stage SLA dashboard.

By default the app runs fully offline with **stub providers** so it is safe and
reproducible. Real providers (Whisper, Deepgram, Azure TTS, ElevenLabs, any LLM)
are enabled behind feature flags + bring-your-own keys placed in the bridge.

## 2. Minimal architecture

```mermaid
flowchart LR
    subgraph App [voice-gateway service]
      API[HTTP/WebSocket API] --> FACT[Pipeline Factory]
      FACT --> INST[Per-call Stateless Instance]
      INST --> REG[Provider Registry]
      INST --> BRIDGE[Config Bridge - lazy keys]
      INST --> TEL[Telemetry / SLA dashboard]
    end
    Client([Client / softphone]) <-->|audio| API
    REG -.-> Providers[(STT / LLM / TTS providers - stub or real)]
    BRIDGE -.-> Secrets[(Per-tenant key store)]
```

Components map 1:1 to the publication: **Pipeline Factory** (§6.1), **Provider
Registry** (§7.2), **Config Bridge** (§7.3), **Stateless Instance** (§7.5),
**Telemetry** (§7.6).

## 3. How it maps to the invention

| App component | Invention requirement |
|---|---|
| Persona config endpoint | R2 — per-persona/tenant selection |
| Registry lookup at request time | R1 — call-time provider selection |
| Lazy memoized key resolver + env fall-back | R3, R4, R11 |
| One instance per request, freed after | R5, R6 |
| `phone:round-trip` event + dashboard | R7, R8, R12 |
| Typed stage errors + vendor-usage event | R9 |
| Pluggable transport adapters | R10 |

## 4. Repository layout (planned)

```
voice-gateway/
  src/
    server.js            # HTTP/WS API
    pipeline-factory.js  # createVoicePipeline per request
    provider-registry.js # STT / LLM / TTS registries (stub + real plug-ins)
    config-bridge.js     # lazy, memoized credential resolver
    telemetry.js         # three-stage event sink + SLA dashboard feed
    adapters/            # transport adapters (streaming, request/response)
  examples/
    two-tenants.js       # two personas, two provider stacks, one process
  deploy/                # generic Kubernetes/Helm manifests (placeholders only)
  README.md
```

## 5. Deployment sketch (generic Kubernetes / AKS)

> Placeholder values only — replace `REGISTRY`, `NAMESPACE`, `HOST` with your own.
> Nothing here references any private infrastructure.

```yaml
# deploy/deployment.yaml (illustrative)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: voice-gateway
spec:
  replicas: 2
  selector:
    matchLabels: { app: voice-gateway }
  template:
    metadata:
      labels: { app: voice-gateway }
    spec:
      containers:
        - name: voice-gateway
          image: REGISTRY/voice-gateway:0.1.0
          ports: [ { containerPort: 8080 } ]
          env:
            # Config bridge is the PRIMARY secret source; these are fall-backs only.
            - name: CONFIG_BRIDGE_URL
              value: "http://config-bridge.svc.local"
          # No provider keys here: they are resolved lazily, per tenant, at call time.
          readinessProbe:
            httpGet: { path: /healthz, port: 8080 }
---
apiVersion: v1
kind: Service
metadata: { name: voice-gateway }
spec:
  selector: { app: voice-gateway }
  ports: [ { port: 80, targetPort: 8080 } ]
```

Generic commands (substitute your own context — none is implied):

```bash
# Build & push to YOUR registry
docker build -t REGISTRY/voice-gateway:0.1.0 .
docker push REGISTRY/voice-gateway:0.1.0

# Deploy to YOUR namespace
kubectl apply -n NAMESPACE -f deploy/
kubectl rollout status deployment/voice-gateway -n NAMESPACE

# Or via Helm (chart to be provided)
# helm upgrade --install voice-gateway ./chart -n NAMESPACE
```

The credential design means **no provider key is mounted into the pod**; keys are
fetched lazily from the config bridge per tenant at call time, so the deployment
manifest carries no secrets.

## 6. Roadmap

1. Core: registry + lazy config bridge + three-stage telemetry (`src/` in this
   repo already demonstrates the core).
2. Transport adapters (streaming media + request/response).
3. Per-stage SLA dashboard.
4. Provider plug-in SDK so third parties can add STT/LLM/TTS providers.
5. Example two-tenant deployment with stub providers, runnable in CI.
