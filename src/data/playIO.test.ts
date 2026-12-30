import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_PLAY } from './samplePlay';
import {
  PLAY_STORAGE_KEY,
  loadPlayFromStorage,
  parsePlayJson,
  playFileName,
  savePlayToStorage,
  serializePlay,
  validatePlay,
} from './playIO';
import type { PlayDocument } from '../types/play';

function clonePlay(): PlayDocument {
  return JSON.parse(serializePlay(SAMPLE_PLAY)) as PlayDocument;
}

function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('play JSON round trip', () => {
  it('serializes and parses the sample play without loss', () => {
    const result = parsePlayJson(serializePlay(SAMPLE_PLAY));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.play).toEqual(SAMPLE_PLAY);
  });

  it('drops unknown fields and keeps only known ones', () => {
    const raw = { ...clonePlay(), extra: 'ignored', offense: (clonePlay().offense).map((t) => ({ ...t, junk: 1 })) };
    const result = validatePlay(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('extra' in result.play).toBe(false);
      expect('junk' in result.play.offense[0]).toBe(false);
    }
  });

  it('accepts a player without a jersey number', () => {
    const play = clonePlay();
    delete play.offense[0].number;
    const result = validatePlay(play);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.play.offense[0].number).toBeUndefined();
  });
});

describe('validation errors', () => {
  it('rejects text that is not JSON', () => {
    const result = parsePlayJson('{ not json');
    expect(result).toEqual({ ok: false, error: 'The text is not valid JSON.' });
  });

  it('rejects non-object values', () => {
    expect(parsePlayJson('[]').ok).toBe(false);
    expect(parsePlayJson('"play"').ok).toBe(false);
    expect(parsePlayJson('null').ok).toBe(false);
  });

  it('rejects a wrong schema version', () => {
    const play = { ...clonePlay(), schemaVersion: 2 };
    const result = validatePlay(play);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('schemaVersion');
  });

  it('rejects bad segment types, easing and waypoints with a path', () => {
    const badType = clonePlay();
    // @ts-expect-error deliberate bad value
    badType.offense[0].segments[0].type = 'teleport';
    const r1 = validatePlay(badType);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('offense[0].segments[0].type');

    const badWaypoint = clonePlay();
    badWaypoint.offense[1].segments[0].waypoints[0] = [1, Number.NaN];
    const r2 = validatePlay(badWaypoint);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('offense[1].segments[0].waypoints[0]');

    const badEasing = clonePlay();
    // @ts-expect-error deliberate bad value
    badEasing.defense[0].segments[0].easing = 'bounce';
    expect(validatePlay(badEasing).ok).toBe(false);
  });

  it('rejects inverted segment times and snap after the end', () => {
    const inverted = clonePlay();
    inverted.offense[0].segments[0].endTime = inverted.offense[0].segments[0].startTime - 1;
    const r1 = validatePlay(inverted);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('endTime must be greater than startTime');

    const lateSnap = { ...clonePlay(), snapTime: 99 };
    const r2 = validatePlay(lateSnap);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('snapTime');
  });

  it('rejects a track whose side does not match its list', () => {
    const play = clonePlay();
    play.defense[0].side = 'offense';
    const result = validatePlay(play);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('defense[0].side');
  });

  it('rejects duplicate player ids across both teams', () => {
    const play = clonePlay();
    play.defense[0] = { ...play.defense[0], id: 'qb' };
    const result = validatePlay(play);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Duplicate player id "qb"');
  });

  it('rejects bad events and missing arrays', () => {
    const badEvent = clonePlay();
    // @ts-expect-error deliberate bad value
    badEvent.events[0].type = 'HALFTIME';
    expect(validatePlay(badEvent).ok).toBe(false);

    const noDefense = { ...clonePlay(), defense: undefined };
    const result = validatePlay(noDefense);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('defense');
  });
});

describe('auto-save storage', () => {
  it('saves and loads a play', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);

    expect(loadPlayFromStorage()).toBeNull();
    expect(savePlayToStorage(SAMPLE_PLAY)).toBe(true);
    expect(storage.getItem(PLAY_STORAGE_KEY)).not.toBeNull();
    expect(loadPlayFromStorage()).toEqual(SAMPLE_PLAY);
  });

  it('ignores corrupt or invalid saved data', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);

    storage.setItem(PLAY_STORAGE_KEY, 'not json');
    expect(loadPlayFromStorage()).toBeNull();

    storage.setItem(PLAY_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, name: 'broken' }));
    expect(loadPlayFromStorage()).toBeNull();
  });

  it('returns null or false when storage throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    vi.stubGlobal('localStorage', throwing);
    expect(loadPlayFromStorage()).toBeNull();
    expect(savePlayToStorage(SAMPLE_PLAY)).toBe(false);
  });
});

describe('playFileName', () => {
  it('turns the play name into a safe json file name', () => {
    expect(playFileName(SAMPLE_PLAY)).toBe('smash-cover-2.json');
    expect(playFileName({ ...SAMPLE_PLAY, name: '  Flood — Cover 3!  ' })).toBe('flood-cover-3.json');
    expect(playFileName({ ...SAMPLE_PLAY, name: '!!!' })).toBe('play.json');
  });
});
