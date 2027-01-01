import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_PLAY } from './samplePlay';
import { buildStarterPlay } from './starterPlays';
import {
  DEFAULT_PLAYBOOK_NAME,
  PLAYBOOK_SCHEMA_VERSION,
  PLAYBOOK_STORAGE_KEY,
  addPlayEntry,
  createEmptyPlaybook,
  loadPlaybookFromStorage,
  parsePlaybookJson,
  playbookFileName,
  removePlayEntry,
  renamePlaybook,
  savePlaybookToStorage,
  serializePlaybook,
} from './playbookIO';
import { duplicatePlay } from '../sim/routeOps';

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

describe('playbook entries', () => {
  it('starts empty with the Frost Hounds playbook name', () => {
    const pb = createEmptyPlaybook();
    expect(pb.name).toBe(DEFAULT_PLAYBOOK_NAME);
    expect(pb.entries).toEqual([]);
    expect(pb.schemaVersion).toBe(PLAYBOOK_SCHEMA_VERSION);
  });

  it('adds plays, keeps the order and never mutates the original', () => {
    const empty = createEmptyPlaybook();
    const flood = buildStarterPlay('flood', 'Cover 3');
    const a = addPlayEntry(empty, SAMPLE_PLAY, 1000);
    expect(a.action).toBe('added');
    expect(empty.entries).toHaveLength(0);

    const b = addPlayEntry(a.playbook, flood, 2000);
    expect(b.action).toBe('added');
    expect(b.playbook.entries.map((e) => e.id)).toEqual([SAMPLE_PLAY.id, flood.id]);
    expect(b.playbook.entries[0]).toEqual({ id: SAMPLE_PLAY.id, addedAt: 1000, play: SAMPLE_PLAY });
    expect(a.playbook.entries).toHaveLength(1);
  });

  it('updates an entry when the same play id is added again', () => {
    const flood = buildStarterPlay('flood', 'Cover 3');
    const first = addPlayEntry(createEmptyPlaybook(), flood, 1000);
    const edited = duplicatePlay(flood, flood.id); // same id, new document
    edited.name = 'Flood — Cover 3 (edited)';
    const second = addPlayEntry(first.playbook, edited, 5000);

    expect(second.action).toBe('updated');
    expect(second.playbook.entries).toHaveLength(1);
    expect(second.playbook.entries[0].play.name).toBe('Flood — Cover 3 (edited)');
    expect(second.playbook.entries[0].addedAt).toBe(5000);
    // The first playbook still holds the old copy.
    expect(first.playbook.entries[0].play.name).toBe('Flood — Cover 3');
  });

  it('removes an entry and leaves the rest alone', () => {
    const a = addPlayEntry(createEmptyPlaybook(), SAMPLE_PLAY, 1).playbook;
    const b = addPlayEntry(a, buildStarterPlay('mesh', 'Cover 4'), 2).playbook;

    const removed = removePlayEntry(b, SAMPLE_PLAY.id);
    expect(removed.entries.map((e) => e.id)).toEqual(['starter-mesh-cover4']);
    expect(removePlayEntry(b, 'missing')).toBe(b);
  });

  it('renames the playbook and ignores blank names', () => {
    const pb = createEmptyPlaybook();
    expect(renamePlaybook(pb, '  Friday Install  ').name).toBe('Friday Install');
    expect(renamePlaybook(pb, '   ')).toBe(pb);
    expect(renamePlaybook(pb, pb.name)).toBe(pb);
  });
});

describe('playbook JSON', () => {
  it('round-trips through serialize and parse', () => {
    let pb = addPlayEntry(createEmptyPlaybook('Game Plan'), SAMPLE_PLAY, 10).playbook;
    pb = addPlayEntry(pb, buildStarterPlay('four-verticals', 'Cover 2'), 20).playbook;
    const parsed = parsePlaybookJson(serializePlaybook(pb));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.playbook.name).toBe('Game Plan');
      expect(parsed.playbook.entries).toEqual(pb.entries);
    }
  });

  it('reports short errors for bad playbooks', () => {
    expect(parsePlaybookJson('{ nope')).toEqual({ ok: false, error: 'The text is not valid JSON.' });
    expect(parsePlaybookJson('[]').ok).toBe(false);

    const wrongVersion = { ...createEmptyPlaybook(), schemaVersion: 9 };
    const r1 = parsePlaybookJson(JSON.stringify(wrongVersion));
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('schemaVersion');

    const noName = { ...createEmptyPlaybook(), name: '  ' };
    expect(parsePlaybookJson(JSON.stringify(noName)).ok).toBe(false);

    const noEntries = { schemaVersion: 1, name: 'X' };
    expect(parsePlaybookJson(JSON.stringify(noEntries)).ok).toBe(false);

    const badPlay = { schemaVersion: 1, name: 'X', entries: [{ addedAt: 1, play: { schemaVersion: 1, name: 'broken' } }] };
    const r2 = parsePlaybookJson(JSON.stringify(badPlay));
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('entries[0].play');

    const duplicate = {
      schemaVersion: 1,
      name: 'X',
      entries: [
        { addedAt: 1, play: SAMPLE_PLAY },
        { addedAt: 2, play: SAMPLE_PLAY },
      ],
    };
    const r3 = parsePlaybookJson(JSON.stringify(duplicate));
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.error).toContain('Duplicate play id');
  });

  it('makes a safe file name', () => {
    expect(playbookFileName(createEmptyPlaybook())).toBe('frost-hounds-playbook-playbook.json');
    expect(playbookFileName({ ...createEmptyPlaybook(), name: '  Friday Night Lights! ' })).toBe(
      'friday-night-lights-playbook.json',
    );
    expect(playbookFileName({ ...createEmptyPlaybook(), name: '!!!' })).toBe('playbook-playbook.json');
  });
});

describe('playbook storage', () => {
  it('returns an empty playbook when nothing is saved', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    expect(loadPlaybookFromStorage()).toEqual(createEmptyPlaybook());
  });

  it('saves and loads the playbook', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    const pb = addPlayEntry(createEmptyPlaybook('Install'), SAMPLE_PLAY, 5).playbook;
    expect(savePlaybookToStorage(pb)).toBe(true);
    expect(storage.getItem(PLAYBOOK_STORAGE_KEY)).not.toBeNull();
    expect(loadPlaybookFromStorage()).toEqual(pb);
  });

  it('ignores corrupt data and never throws when storage fails', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    storage.setItem(PLAYBOOK_STORAGE_KEY, 'not json');
    expect(loadPlaybookFromStorage()).toEqual(createEmptyPlaybook());

    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    vi.stubGlobal('localStorage', throwing);
    expect(loadPlaybookFromStorage()).toEqual(createEmptyPlaybook());
    expect(savePlaybookToStorage(createEmptyPlaybook())).toBe(false);
  });
});
