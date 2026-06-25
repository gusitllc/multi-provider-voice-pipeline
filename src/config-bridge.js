// config-bridge.js
// ─────────────────────────────────────────────────────────────────────────────
// Clean-room, illustrative implementation of a LAZY, MEMOIZED credential
// resolver with an environment-variable fall-back. Demonstrates requirements
// R3 (lazy first-use), R4 (memoized + env fall-back), R11 (no hardcoded keys).
//
// This file contains NO real secrets, endpoints, or proprietary code. The
// "bridge" is simulated by an in-memory, per-tenant key map injected by the
// caller. In a real deployment the bridge would resolve effective config
// (including secrets) from a secret manager at use time.
// ─────────────────────────────────────────────────────────────────────────────

'use strict';

/**
 * Create a config bridge.
 *
 * @param {object} [options]
 * @param {(provider: string, ctx: object) => Promise<string|undefined>} [options.fetchKey]
 *        Async function that resolves a provider credential at use time. If
 *        omitted, the bridge is considered UNAVAILABLE and the resolver falls
 *        back to the environment (standalone mode).
 * @param {Record<string,string>} [options.env]  Environment map for fall-back
 *        (defaults to process.env). Keys named `<PROVIDER>_API_KEY` upper-cased.
 */
function createConfigBridge(options = {}) {
  const env = options.env || process.env;

  // ── Lazy + memoized loader state ──────────────────────────────────────────
  // The loader is NOT constructed at module load. It is built at most once, on
  // first use, behind this guard (memoization).
  let _loader = null;
  let _loaderBuilt = false;
  // Telemetry for the self-check: how the loader was built and used.
  const audit = { loaderBuildCount: 0, viaBridge: 0, viaEnv: 0 };

  function _ensureLoader() {
    if (_loaderBuilt) return;       // memoized — runs at most once per bridge
    _loaderBuilt = true;
    audit.loaderBuildCount += 1;
    if (typeof options.fetchKey === 'function') {
      _loader = async (provider, ctx) => options.fetchKey(provider, ctx);
    } else {
      _loader = null;               // standalone — env fall-back at call site
    }
  }

  function _envKeyName(provider) {
    return `${String(provider).toUpperCase()}_API_KEY`;
  }

  /**
   * Resolve a provider credential LAZILY at first use. Never eagerly loaded.
   *
   * @param {string} provider  e.g. 'deepgram' | 'whisper' | 'azure' | 'elevenlabs'
   * @param {object} [ctx]     e.g. { tenantId, personaId } for per-tenant routing
   * @returns {Promise<string>} the resolved key
   * @throws if neither the bridge nor the environment yields a key
   */
  async function resolveKey(provider, ctx = {}) {
    _ensureLoader();
    if (_loader) {
      const key = await _loader(provider, ctx);
      if (key) { audit.viaBridge += 1; return key; }
      // Bridge present but had no key for this tenant/provider → try env.
    }
    const envKey = env[_envKeyName(provider)];
    if (envKey) { audit.viaEnv += 1; return envKey; }
    throw new Error(
      `No credential for provider "${provider}" ` +
      `(bridge ${_loader ? 'returned none' : 'unavailable'}; env ${_envKeyName(provider)} unset)`,
    );
  }

  /** Inspect lazy/memoization behavior — used by the self-check. */
  function getAudit() {
    return { ...audit, loaderBuilt: _loaderBuilt };
  }

  return Object.freeze({ resolveKey, getAudit });
}

module.exports = { createConfigBridge };
