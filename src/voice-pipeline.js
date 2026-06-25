// voice-pipeline.js
// ─────────────────────────────────────────────────────────────────────────────
// Clean-room, illustrative implementation of the published combination:
//   - call-time per-persona provider selection (R1, R2)
//   - lazy bridge-resolved credentials (R3, R4) — delegated to config-bridge
//   - per-call STATELESS instance lifecycle, destroyed on hangup (R5, R6)
//   - THREE independent latency stages emitted as one event (R7, R8)
//   - typed per-call stage errors (R9)
//
// This is NOT production code. Providers are stubs (see provider-registry.js).
// No secrets, no network, no proprietary source.
// ─────────────────────────────────────────────────────────────────────────────

'use strict';

const { resolveProvider } = require('./provider-registry');

// Process defaults — sourced from config/env, used ONLY as the lowest-precedence
// fall-back when nothing more specific is provided per call (R11: no hardcoding
// of secrets; these are non-secret provider IDS).
const DEFAULT_STT = process.env.VOICE_DEFAULT_STT || 'deepgram';
const DEFAULT_TTS = process.env.VOICE_DEFAULT_TTS || 'azure';

/**
 * Construct ONE stateless pipeline instance for ONE active call (R5).
 *
 * @param {object} opts
 * @param {string}   opts.personaId
 * @param {object}   opts.bridge        config bridge with resolveKey(provider, ctx)
 * @param {object}  [opts.voiceProfile] per-persona voice config
 * @param {string}  [opts.sttProvider]  call-time STT selection (R1/R2)
 * @param {string}  [opts.ttsProvider]  call-time TTS selection (R1/R2)
 * @param {object}  [opts.ctx]          routing context, e.g. { tenantId }
 * @param {{emit?:Function}} [opts.events]
 * @param {Function} [opts.log]
 */
function createVoicePipeline(opts) {
  const {
    personaId,
    bridge,
    voiceProfile = {},
    sttProvider = DEFAULT_STT,   // selection precedence: explicit > (caller maps profile) > default
    ttsProvider = DEFAULT_TTS,
    ctx = {},
    events,
    log = () => {},
  } = opts;

  if (!bridge || typeof bridge.resolveKey !== 'function') {
    throw new Error('createVoicePipeline requires a config bridge with resolveKey()');
  }

  // Per-instance counters ONLY — no cross-call state (R5).
  let totalTokens = 0;
  let totalDurationMs = 0;
  let chunksProcessed = 0;
  let destroyed = false;

  function _assertLive() {
    if (destroyed) throw new Error('voice pipeline instance has been destroyed');
  }

  // ── Stage 1: STT ───────────────────────────────────────────────────────────
  async function transcribe(audioData, meta = {}) {
    _assertLive();
    const start = Date.now();
    const impl = resolveProvider('stt', sttProvider);   // call-time lookup (R1)
    let out;
    try {
      out = await impl(audioData, meta, bridge, ctx);    // bridge resolves key (R3)
    } catch (err) {
      events?.emit?.('voice:stage-error', { personaId, stage: 'stt', provider: sttProvider, error: String(err) });
      throw new Error(`STT(${sttProvider}) failed: ${err.message}`);   // typed (R9)
    }
    const durationMs = Date.now() - start;
    chunksProcessed += 1;
    totalDurationMs += durationMs;
    return { ...out, durationMs };
  }

  // ── Stage 3: TTS ───────────────────────────────────────────────────────────
  async function synthesize(text) {
    _assertLive();
    const start = Date.now();
    const impl = resolveProvider('tts', ttsProvider);   // call-time lookup (R1)
    let out;
    try {
      out = await impl(text, voiceProfile, bridge, ctx); // bridge resolves key (R3)
    } catch (err) {
      events?.emit?.('voice:stage-error', { personaId, stage: 'tts', provider: ttsProvider, error: String(err) });
      throw new Error(`TTS(${ttsProvider}) failed: ${err.message}`);   // typed (R9)
    }
    const durationMs = Date.now() - start;
    return { ...out, durationMs };
  }

  // ── Full round-trip: audio → STT → brain(LLM) → TTS → audio ────────────────
  // Stage 2 (LLM) is INJECTED per call as brainFn (R15-style), making the LLM
  // provider as swappable as the speech stages.
  async function processRoundTrip(inboundAudio, brainFn, meta = {}) {
    _assertLive();
    const roundTripStart = Date.now();

    // 1. STT
    const stt = await transcribe(inboundAudio, meta);
    if (!String(stt.text || '').trim()) {
      return { userText: '', responseText: '', audioBuffer: null, format: null,
        sttMs: stt.durationMs, brainMs: 0, ttsMs: 0,
        totalMs: Date.now() - roundTripStart, tokensUsed: 0 };
    }

    // 2. Brain LLM (injected provider)
    const brainStart = Date.now();
    const brainResult = await brainFn(personaId, stt.text);
    const responseText = typeof brainResult === 'string'
      ? brainResult
      : (brainResult?.text || brainResult?.response || '');
    const tokensUsed = brainResult?.tokensUsed || brainResult?.tokens_used || 0;
    totalTokens += tokensUsed;

    // 3. TTS
    const tts = await synthesize(responseText);

    // THREE independent stage latencies + total (R7/R8). brainMs isolates the
    // LLM portion by excluding synthesis time from the post-brainStart span.
    const event = {
      personaId,
      userText: stt.text,
      responseText,
      sttMs: stt.durationMs,
      brainMs: Math.max(0, Date.now() - brainStart - (tts.durationMs || 0)),
      ttsMs: tts.durationMs,
      totalMs: Date.now() - roundTripStart,
      tokensUsed,
      sttProvider, ttsProvider,
    };
    events?.emit?.('phone:round-trip', event);
    log(`round-trip persona=${personaId} stt=${event.sttMs}ms brain=${event.brainMs}ms tts=${event.ttsMs}ms total=${event.totalMs}ms`);

    return {
      userText: stt.text,
      responseText,
      audioBuffer: tts.audioBuffer,
      format: tts.format,
      sampleRate: tts.sampleRate,
      ...event,
    };
  }

  function getStats() {
    return {
      personaId, sttProvider, ttsProvider,
      chunksProcessed, totalTokens, totalDurationMs,
      avgChunkMs: chunksProcessed ? Math.round(totalDurationMs / chunksProcessed) : 0,
      destroyed,
    };
  }

  // Destroy on hangup (R6): release connections, zero counters, mark dead.
  function destroy() {
    chunksProcessed = 0;
    totalTokens = 0;
    totalDurationMs = 0;
    destroyed = true;
  }

  return Object.freeze({ transcribe, synthesize, processRoundTrip, getStats, destroy });
}

module.exports = { createVoicePipeline, DEFAULT_STT, DEFAULT_TTS };
