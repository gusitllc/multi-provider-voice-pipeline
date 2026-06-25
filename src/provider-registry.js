// provider-registry.js
// ─────────────────────────────────────────────────────────────────────────────
// Clean-room, illustrative provider registries for the three pipeline stages.
// Demonstrates R1: STT, LLM, and TTS providers are interchangeable registry
// entries, looked up by id AT CALL TIME.
//
// Providers here are STUBS that run offline. Each stub still calls
// `bridge.resolveKey(provider, ctx)` so the lazy-credential path (R3/R4) is
// exercised, then returns a deterministic fake result with a measured duration.
// No real network calls, no real keys.
// ─────────────────────────────────────────────────────────────────────────────

'use strict';

function _now() { return Date.now(); }

// Simulate provider latency deterministically (illustrative only).
function _simWork(ms) {
  const end = _now() + ms;
  // Busy-free simulation: we just record the intended duration; the pipeline
  // measures wall-clock around the (near-instant) stub. For the self-check we
  // return the intended duration so assertions are stable.
  return { intendedMs: ms, end };
}

// ── STT registry ─────────────────────────────────────────────────────────────
const STT = {
  async whisper(audio, meta, bridge, ctx) {
    await bridge.resolveKey('whisper', ctx);          // lazy key (R3)
    _simWork(20);
    return { text: meta.fakeText || '[whisper transcript]', confidence: 0.95, provider: 'whisper' };
  },
  async deepgram(audio, meta, bridge, ctx) {
    await bridge.resolveKey('deepgram', ctx);         // lazy key (R3)
    _simWork(15);
    return { text: meta.fakeText || '[deepgram transcript]', confidence: 0.91, provider: 'deepgram' };
  },
};

// ── TTS registry ─────────────────────────────────────────────────────────────
const TTS = {
  async azure(text, voiceProfile, bridge, ctx) {
    await bridge.resolveKey('azure', ctx);            // lazy key (R3)
    _simWork(25);
    return { audioBuffer: Buffer.from(`azure:${text}`), format: 'mulaw', sampleRate: 8000, provider: 'azure' };
  },
  async elevenlabs(text, voiceProfile, bridge, ctx) {
    await bridge.resolveKey('elevenlabs', ctx);       // lazy key (R3)
    _simWork(30);
    return { audioBuffer: Buffer.from(`11l:${text}`), format: 'mp3', sampleRate: 44100, provider: 'elevenlabs' };
  },
};

/**
 * Resolve a provider implementation AT CALL TIME (R1).
 * @param {'stt'|'tts'} stage
 * @param {string} id
 */
function resolveProvider(stage, id) {
  const table = stage === 'stt' ? STT : stage === 'tts' ? TTS : null;
  if (!table) throw new Error(`Unknown stage "${stage}"`);
  const impl = table[id];
  if (!impl) throw new Error(`Unknown ${stage} provider "${id}"`);
  return impl;
}

function listProviders(stage) {
  const table = stage === 'stt' ? STT : stage === 'tts' ? TTS : {};
  return Object.keys(table);
}

module.exports = { STT, TTS, resolveProvider, listProviders };
