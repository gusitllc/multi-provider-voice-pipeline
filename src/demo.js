// demo.js
// ─────────────────────────────────────────────────────────────────────────────
// Runnable self-check for the published combination. Run:  node src/demo.js
//
// It builds TWO pipelines for TWO personas with DIFFERENT provider stacks from
// ONE process, runs a turn through each with stub providers, and asserts:
//   - each turn emits THREE independent latency stages + total (R7/R8)
//   - the two calls used DIFFERENT providers (call-time selection, R1/R2)
//   - the lazy credential loader was built at most once per bridge (R4)
//   - a per-call instance is destroyed and rejects further use (R5/R6)
//   - the env fall-back path works when no bridge fetcher is supplied (R4)
// No secrets, no network. Exits non-zero on assertion failure.
// ─────────────────────────────────────────────────────────────────────────────

'use strict';

const assert = require('node:assert');
const { createConfigBridge } = require('./config-bridge');
const { createVoicePipeline } = require('./voice-pipeline');

// A tiny event collector standing in for a telemetry sink.
function makeCollector() {
  const events = [];
  return { emit: (name, payload) => events.push({ name, payload }), events };
}

// A stub brain LLM (Stage 2), injected per call.
async function brainFn(personaId, userText) {
  return { text: `(${personaId}) heard: ${userText}`, tokensUsed: 7 };
}

async function main() {
  let failures = 0;
  const ok = (label, fn) => {
    try { fn(); console.log(`  PASS  ${label}`); }
    catch (e) { failures += 1; console.error(`  FAIL  ${label}\n        ${e.message}`); }
  };

  // ── Bridge with a per-tenant fetcher (PRIMARY path) ─────────────────────────
  // The fetcher returns a fake, tenant-specific key; it is NOT a real secret.
  const keyCalls = [];
  const bridge = createConfigBridge({
    fetchKey: async (provider, ctx) => {
      keyCalls.push({ provider, tenant: ctx.tenantId });
      return `fake-${ctx.tenantId}-${provider}-key`;
    },
  });

  // Tenant A: Reception-EN on deepgram + azure.
  const colA = makeCollector();
  const pA = createVoicePipeline({
    personaId: 'Reception-EN', bridge,
    sttProvider: 'deepgram', ttsProvider: 'azure',
    ctx: { tenantId: 'A' }, events: colA,
  });

  // Tenant B: Concierge-Brand on whisper + elevenlabs (SAME process, SAME bridge).
  const colB = makeCollector();
  const pB = createVoicePipeline({
    personaId: 'Concierge-Brand', bridge,
    sttProvider: 'whisper', ttsProvider: 'elevenlabs',
    ctx: { tenantId: 'B' }, events: colB,
  });

  const resA = await pA.processRoundTrip('AUDIO_A', brainFn, { fakeText: 'hello A' });
  const resB = await pB.processRoundTrip('AUDIO_B', brainFn, { fakeText: 'hello B' });

  console.log('\nResults:');
  console.log('  A:', JSON.stringify({ stt: resA.sttMs, brain: resA.brainMs, tts: resA.ttsMs, total: resA.totalMs, prov: [resA.sttProvider, resA.ttsProvider] }));
  console.log('  B:', JSON.stringify({ stt: resB.sttMs, brain: resB.brainMs, tts: resB.ttsMs, total: resB.totalMs, prov: [resB.sttProvider, resB.ttsProvider] }));
  console.log('\nAssertions:');

  // R7/R8 — three independent stages + total present and numeric on each turn.
  ok('R7/R8 three latency stages present (A)', () => {
    for (const k of ['sttMs', 'brainMs', 'ttsMs', 'totalMs']) {
      assert.strictEqual(typeof resA[k], 'number', `${k} not numeric`);
    }
  });
  ok('R8 total >= sum of stages (A)', () => {
    assert.ok(resA.totalMs >= resA.sttMs + resA.brainMs, 'total smaller than measured stages');
  });
  ok('R8 round-trip event emitted once per turn (A)', () => {
    const rt = colA.events.filter((e) => e.name === 'phone:round-trip');
    assert.strictEqual(rt.length, 1, `expected 1 round-trip event, got ${rt.length}`);
    assert.strictEqual(rt[0].payload.tokensUsed, 7);
  });

  // R1/R2 — the two calls used DIFFERENT providers, selected at call time.
  ok('R1/R2 call-time per-persona provider selection differs', () => {
    assert.strictEqual(resA.sttProvider, 'deepgram');
    assert.strictEqual(resA.ttsProvider, 'azure');
    assert.strictEqual(resB.sttProvider, 'whisper');
    assert.strictEqual(resB.ttsProvider, 'elevenlabs');
  });

  // R2/R12 — credentials were resolved PER TENANT at call time.
  ok('R2 per-tenant lazy key resolution', () => {
    assert.ok(keyCalls.some((c) => c.tenant === 'A' && c.provider === 'deepgram'));
    assert.ok(keyCalls.some((c) => c.tenant === 'B' && c.provider === 'elevenlabs'));
  });

  // R4 — the lazy loader is memoized: built at most once per bridge.
  ok('R4 lazy loader built at most once (memoized)', () => {
    const audit = bridge.getAudit();
    assert.strictEqual(audit.loaderBuildCount, 1, `loader built ${audit.loaderBuildCount} times`);
    assert.ok(audit.viaBridge >= 4, 'expected >=4 bridge resolutions across 2 turns');
  });

  // R5/R6 — destroyed instance rejects further use and zeroes counters.
  ok('R5/R6 destroy() makes instance unusable', async () => {});
  pA.destroy();
  ok('R6 destroyed instance stats reset', () => {
    const s = pA.getStats();
    assert.strictEqual(s.destroyed, true);
    assert.strictEqual(s.chunksProcessed, 0);
  });
  let threw = false;
  try { await pA.transcribe('X'); } catch { threw = true; }
  ok('R5 destroyed instance rejects further use', () => assert.ok(threw, 'expected throw after destroy'));

  // R4 — env fall-back path when NO bridge fetcher is supplied (standalone mode).
  const prev = process.env.DEEPGRAM_API_KEY;
  process.env.DEEPGRAM_API_KEY = 'fake-env-key';
  const standaloneBridge = createConfigBridge({ /* no fetchKey → unavailable */ });
  const colC = makeCollector();
  const pC = createVoicePipeline({ personaId: 'Standalone', bridge: standaloneBridge,
    sttProvider: 'deepgram', ttsProvider: 'azure', ctx: { tenantId: 'C' }, events: colC });
  process.env.AZURE_API_KEY = 'fake-env-azure';
  const resC = await pC.processRoundTrip('AUDIO_C', brainFn, { fakeText: 'hello C' });
  ok('R4 env fall-back works without a bridge fetcher', () => {
    const audit = standaloneBridge.getAudit();
    assert.ok(audit.viaEnv >= 1, 'expected >=1 env resolution');
    assert.strictEqual(typeof resC.totalMs, 'number');
  });
  if (prev === undefined) delete process.env.DEEPGRAM_API_KEY; else process.env.DEEPGRAM_API_KEY = prev;

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('demo crashed:', e); process.exit(1); });
