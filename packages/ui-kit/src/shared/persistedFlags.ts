/** @codex { "id": "pithy.ui-kit.shared-persisted-flags", "title": "Persisted On/Off Flags", "category": "runtime" } */

/**
 * Read a persisted map of on/off flags.
 *
 * Deliberately total: every failure mode degrades to an empty map rather than throwing.
 * The `localStorage` **access itself** is inside the `try`, not just the
 * `getItem` call — some embedders (and Safari with cookies blocked) throw a
 * SecurityError on merely touching `window.localStorage`, so a guard that only
 * wrapped `getItem` would still take the page down.
 *
 * Values are filtered to booleans one by one, so a hand-edited or
 * version-skewed blob contributes whatever entries are still valid instead of
 * poisoning the whole map.
 *
 * The map has no prototype: callers look up labels and ids, and one named
 * "constructor" must not find `Object.prototype.constructor`.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-persisted-flags","name":"readPersistedFlags","stability":"internal","signature":"(key: string | null) => Record<string, boolean>"} */
export function readPersistedFlags(
  key: string | null
): Record<string, boolean> {
  const out = Object.create(null) as Record<string, boolean>;
  if (!key || typeof window === 'undefined') return out;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return out;
    }
    for (const [entryKey, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (typeof value === 'boolean') out[entryKey] = value;
    }
    return out;
  } catch {
    // Corrupt JSON, blocked storage, or an exotic embedder: use the defaults.
    return out;
  }
}

/**
 * Persist a map of on/off flags, swallowing every storage failure.
 *
 * `setItem` throws on quota exhaustion and in Safari private mode, and neither
 * is worth failing a click over: the component keeps working, it just forgets
 * across reloads.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-persisted-flags","name":"writePersistedFlags","stability":"internal","signature":"(key: string | null, state: Record<string, boolean>) => void"} */
export function writePersistedFlags(
  key: string | null,
  state: Record<string, boolean>
): void {
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* Quota, private mode, blocked storage — persistence is best-effort. */
  }
}
