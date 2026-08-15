// Versioned recorder storage, keyed by session context.
//
// The previous implementation stored a single `mahjong_recorder` id in
// localStorage. That id is global across sessions, so after switching
// sessions a stale id could (a) match an unrelated player in the new session,
// or (b) not match any player yet still leave score inputs enabled.
//
// We now store a map from session context -> recorder player id, e.g.:
//   { "v": 1, "recorders": { "default": 3, "session:12": 7 } }
//
// All functions here are pure (no React, no direct localStorage access except
// the two I/O helpers) so they can be unit-tested in isolation.

const STORAGE_KEY = "mahjong_recorder_v1";
const VERSION = 1;

export type RecorderMap = Record<string, number>;

/** Context key for the implicit "no saved session" mode. */
export const DEFAULT_CONTEXT = "default";

/** Build the storage context key for a session (or the default). */
export function recorderContextKey(sessionId: number | null): string {
  return sessionId == null ? DEFAULT_CONTEXT : `session:${sessionId}`;
}

interface StoredShape {
  v?: number;
  recorders?: RecorderMap;
}

/**
 * Parse the raw localStorage string into a recorder map.
 * Malformed, missing-version, or non-object values yield an empty map rather
 * than throwing, so corrupt storage never breaks rendering.
 */
export function parseRecorderMap(raw: string | null): RecorderMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const shape = parsed as StoredShape;
    if (shape.v !== VERSION) return {};
    const recorders = shape.recorders;
    if (typeof recorders !== "object" || recorders === null) return {};
    // Keep only entries whose values are finite numbers.
    const clean: RecorderMap = {};
    for (const [key, value] of Object.entries(recorders)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

/** Serialize a recorder map for localStorage. */
export function serializeRecorderMap(map: RecorderMap): string {
  return JSON.stringify({ v: VERSION, recorders: map });
}

/** Read the recorder map from localStorage (defensively). */
export function readRecorderMap(storage: Storage = localStorage): RecorderMap {
  return parseRecorderMap(storage.getItem(STORAGE_KEY));
}

/** Persist the full recorder map to localStorage. */
export function writeRecorderMap(map: RecorderMap, storage: Storage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, serializeRecorderMap(map));
  } catch {
    // Storage may be full or unavailable (private mode); the in-memory map is
    // still authoritative for this session, so fail silently.
  }
}

/** Return a new map with the given context set to `recorderId`. */
export function setRecorderFor(map: RecorderMap, contextKey: string, recorderId: number): RecorderMap {
  return { ...map, [contextKey]: recorderId };
}

/** Return a new map with the given context removed (recorder unlocked). */
export function clearRecorderFor(map: RecorderMap, contextKey: string): RecorderMap {
  const next = { ...map };
  delete next[contextKey];
  return next;
}
