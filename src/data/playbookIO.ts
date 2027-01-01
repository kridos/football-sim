import { PLAY_UNITS, playUnit, type PlayDocument } from '../types/play';
import { validatePlay } from './playIO';

/**
 * Playbook storage: a named list of saved plays.
 *
 * The playbook lives in localStorage so it survives a page reload, and it can
 * be saved to a JSON file or loaded back from one. Each play in the playbook
 * is a full PlayDocument and uses the same validator as single-play import.
 */

export const PLAYBOOK_STORAGE_KEY = 'gridiron-studio:playbook:v1';
export const PLAYBOOK_SCHEMA_VERSION = 1 as const;
export const DEFAULT_PLAYBOOK_NAME = 'Frost Hounds Playbook';
/** What it was called before. Playbooks nobody renamed follow along. */
const OLD_PLAYBOOK_NAMES = ['Huskies Playbook', 'Scruskies Playbook'];

export interface PlaybookEntry {
  /** Same as the play id: adding the same play again updates its entry. */
  id: string;
  addedAt: number;
  play: PlayDocument;
}

export interface PlaybookDocument {
  schemaVersion: typeof PLAYBOOK_SCHEMA_VERSION;
  name: string;
  entries: PlaybookEntry[];
}

export type PlaybookParseResult =
  | { ok: true; playbook: PlaybookDocument }
  | { ok: false; error: string };

export function createEmptyPlaybook(name = DEFAULT_PLAYBOOK_NAME): PlaybookDocument {
  return { schemaVersion: PLAYBOOK_SCHEMA_VERSION, name, entries: [] };
}

/** Add a play, or replace the saved copy when a play with the same id is already in the playbook. */
export function addPlayEntry(
  playbook: PlaybookDocument,
  play: PlayDocument,
  now: number = Date.now(),
): { playbook: PlaybookDocument; action: 'added' | 'updated' } {
  const index = playbook.entries.findIndex((entry) => entry.id === play.id);
  if (index >= 0) {
    const entries = playbook.entries.slice();
    entries[index] = { id: play.id, addedAt: now, play };
    return { playbook: { ...playbook, entries }, action: 'updated' };
  }
  return {
    playbook: { ...playbook, entries: [...playbook.entries, { id: play.id, addedAt: now, play }] },
    action: 'added',
  };
}

/** Saved plays split into Offense, Defense and Special Teams, in the order they were added. */
export function groupByUnit(entries: PlaybookEntry[]) {
  return PLAY_UNITS.map((unit) => ({ ...unit, entries: entries.filter((e) => playUnit(e.play) === unit.id) }));
}

export function removePlayEntry(playbook: PlaybookDocument, entryId: string): PlaybookDocument {
  const entries = playbook.entries.filter((entry) => entry.id !== entryId);
  return entries.length === playbook.entries.length ? playbook : { ...playbook, entries };
}

export function renamePlaybook(playbook: PlaybookDocument, name: string): PlaybookDocument {
  const trimmed = name.trim();
  return trimmed && trimmed !== playbook.name ? { ...playbook, name: trimmed } : playbook;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** File name for a saved playbook, e.g. "frost-hounds-playbook-playbook.json". */
export function playbookFileName(playbook: PlaybookDocument): string {
  return `${slugify(playbook.name) || 'playbook'}-playbook.json`;
}

/** Pretty-printed JSON for a saved file. */
export function serializePlaybook(playbook: PlaybookDocument): string {
  return JSON.stringify(playbook, null, 2);
}

/** Validate untrusted playbook JSON (file import or localStorage) and return a clean copy. */
export function parsePlaybookJson(text: string): PlaybookParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The text is not valid JSON.' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: 'The playbook must be a JSON object.' };
  }
  const raw = value as Record<string, unknown>;
  if (raw.schemaVersion !== PLAYBOOK_SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported playbook schemaVersion. Expected ${PLAYBOOK_SCHEMA_VERSION}.` };
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) {
    return { ok: false, error: 'name must be a non-empty string.' };
  }
  if (!Array.isArray(raw.entries)) {
    return { ok: false, error: 'entries must be an array of plays.' };
  }
  const entries: PlaybookEntry[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.entries.length; i += 1) {
    const entry = raw.entries[i];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return { ok: false, error: `entries[${i}] must be an object.` };
    }
    const record = entry as Record<string, unknown>;
    const parsed = validatePlay(record.play);
    if (!parsed.ok) {
      return { ok: false, error: `entries[${i}].play: ${parsed.error}` };
    }
    if (seen.has(parsed.play.id)) {
      return { ok: false, error: `Duplicate play id "${parsed.play.id}" in the playbook.` };
    }
    seen.add(parsed.play.id);
    const addedAt = typeof record.addedAt === 'number' && Number.isFinite(record.addedAt) ? record.addedAt : 0;
    entries.push({ id: parsed.play.id, addedAt, play: parsed.play });
  }
  return {
    ok: true,
    playbook: { schemaVersion: PLAYBOOK_SCHEMA_VERSION, name: OLD_PLAYBOOK_NAMES.includes(raw.name.trim()) ? DEFAULT_PLAYBOOK_NAME : raw.name.trim(), entries },
  };
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Save the playbook to this browser. Returns false when storage is not available. */
export function savePlaybookToStorage(playbook: PlaybookDocument): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(PLAYBOOK_STORAGE_KEY, JSON.stringify(playbook));
    return true;
  } catch {
    return false;
  }
}

/** Load the saved playbook. Returns an empty playbook when nothing valid is stored. */
export function loadPlaybookFromStorage(): PlaybookDocument {
  const storage = getStorage();
  if (!storage) return createEmptyPlaybook();
  try {
    const raw = storage.getItem(PLAYBOOK_STORAGE_KEY);
    if (!raw) return createEmptyPlaybook();
    const result = parsePlaybookJson(raw);
    return result.ok ? result.playbook : createEmptyPlaybook();
  } catch {
    return createEmptyPlaybook();
  }
}

/** Start a browser download of the playbook as a JSON file. Returns the file name. */
export function downloadPlaybookJson(playbook: PlaybookDocument): string {
  const fileName = playbookFileName(playbook);
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return fileName;
  }
  const blob = new Blob([serializePlaybook(playbook)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
