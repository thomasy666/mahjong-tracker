import { describe, it, expect } from 'vitest'
import {
  parseRecorderMap,
  serializeRecorderMap,
  readRecorderMap,
  writeRecorderMap,
  setRecorderFor,
  clearRecorderFor,
  recorderContextKey,
} from '../lib/recorderStorage'

describe('recorderContextKey', () => {
  it('maps null to the default context', () => {
    expect(recorderContextKey(null)).toBe('default')
  })

  it('maps a session id to session:<id>', () => {
    expect(recorderContextKey(12)).toBe('session:12')
  })
})

describe('parseRecorderMap', () => {
  it('returns an empty map for null/empty input', () => {
    expect(parseRecorderMap(null)).toEqual({})
    expect(parseRecorderMap('')).toEqual({})
  })

  it('returns an empty map for malformed JSON', () => {
    expect(parseRecorderMap('{not json')).toEqual({})
  })

  it('returns an empty map for a non-object payload', () => {
    expect(parseRecorderMap('"hello"')).toEqual({})
    expect(parseRecorderMap('42')).toEqual({})
  })

  it('returns an empty map for a mismatched version', () => {
    expect(parseRecorderMap(JSON.stringify({ v: 99, recorders: { default: 1 } }))).toEqual({})
  })

  it('parses a valid versioned map', () => {
    const raw = JSON.stringify({ v: 1, recorders: { default: 3, 'session:12': 7 } })
    expect(parseRecorderMap(raw)).toEqual({ default: 3, 'session:12': 7 })
  })

  it('drops entries whose values are not finite numbers', () => {
    const parsed = parseRecorderMap(JSON.stringify({ v: 1, recorders: { a: 'x', b: null, c: 5 } }))
    expect(parsed).toEqual({ c: 5 })
  })

  it('round-trips through serialize', () => {
    const map = { default: 1, 'session:2': 9 }
    expect(parseRecorderMap(serializeRecorderMap(map))).toEqual(map)
  })
})

describe('set/clear recorder', () => {
  it('sets a context without mutating the original map', () => {
    const base = { default: 1 }
    const next = setRecorderFor(base, 'session:5', 8)
    expect(next).toEqual({ default: 1, 'session:5': 8 })
    expect(base).toEqual({ default: 1 })
  })

  it('clears a context without mutating the original map', () => {
    const base = { default: 1, 'session:5': 8 }
    expect(clearRecorderFor(base, 'session:5')).toEqual({ default: 1 })
    expect(base).toEqual({ default: 1, 'session:5': 8 })
  })
})

describe('storage I/O helpers', () => {
  function fakeStorage(): Storage {
    let store: Record<string, string> = {}
    return {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = String(v) },
      removeItem: (k) => { delete store[k] },
      clear: () => { store = {} },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length },
    }
  }

  it('reads back a written map', () => {
    const storage = fakeStorage()
    writeRecorderMap({ default: 3 }, storage)
    expect(readRecorderMap(storage)).toEqual({ default: 3 })
  })

  it('reads an empty map when nothing is stored', () => {
    expect(readRecorderMap(fakeStorage())).toEqual({})
  })

  it('does not throw when storage is unavailable', () => {
    const broken = {
      getItem: () => null,
      setItem: () => { throw new Error('quota') },
    } as unknown as Storage
    expect(() => writeRecorderMap({ default: 1 }, broken)).not.toThrow()
  })
})
