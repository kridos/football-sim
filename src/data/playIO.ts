import {
  PLAY_SCHEMA_VERSION,
  PLAY_UNITS,
  type CoverageTag,
  type EasingName,
  type EventType,
  type MoveSegment,
  type PlayCategory,
  type PlayDocument,
  type PlayUnit,
  type PlayerTrack,
  type SegmentType,
  type TeamSide,
  type TimelineEvent,
  type Vec2,
} from '../types/play';

/**
 * Play document import, export, validation and browser auto-save.
 *
 * parsePlayJson() checks untrusted JSON (a file the user picked, or the copy
 * in localStorage) and returns a clean PlayDocument built only from known
 * fields, or a short error message that can be shown in the UI.
 */

/** Keeps the site's first name, so plays people already saved are still found. */
export const PLAY_STORAGE_KEY = 'gridiron-studio:play:v1';

export type PlayParseResult = { ok: true; play: PlayDocument } | { ok: false; error: string };

const SEGMENT_TYPES: readonly SegmentType[] = ['motion', 'dropback', 'stem', 'break', 'block', 'zone', 'blitz'];
const EASINGS: readonly EasingName[] = ['linear', 'easeIn', 'easeOut', 'easeInOut'];
const EVENT_TYPES: readonly EventType[] = ['SNAP', 'DROP_PLANT', 'THROW_WINDOW_START', 'THROW_WINDOW_END', 'PASS_RELEASE', 'KICK'];
const UNITS: readonly PlayUnit[] = PLAY_UNITS.map((u) => u.id);
const CATEGORIES: readonly PlayCategory[] = ['pass', 'run', 'play-action', 'screen', 'rpo', 'other'];
const COVERAGE_TAGS: readonly CoverageTag[] = ['Cover 0', 'Cover 1', 'Cover 2', 'Cover 3', 'Cover 4', 'Man', 'Blitz', 'Custom'];
const TEAM_SIDES: readonly TeamSide[] = ['offense', 'defense'];

/** Longest note on a play, in characters. */
export const MAX_NOTE = 2000;

class PlayParseError extends Error {}

function fail(message: string): never {
  throw new PlayParseError(message);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isOneOf = <T extends string>(value: unknown, list: readonly T[]): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

function parseVec2(value: unknown, path: string): Vec2 {
  if (!Array.isArray(value)) fail(`${path} must be an array [x, z].`);
  if (value.length !== 2) fail(`${path} must have exactly two numbers [x, z].`);
  const x = value[0];
  const z = value[1];
  if (!isFiniteNumber(x) || !isFiniteNumber(z)) fail(`${path} must be two finite numbers [x, z].`);
  return [x, z];
}

function parseSegment(value: unknown, path: string): MoveSegment {
  if (!isRecord(value)) fail(`${path} must be an object.`);
  if (!isNonEmptyString(value.id)) fail(`${path}.id must be a non-empty string.`);
  if (!isOneOf(value.type, SEGMENT_TYPES)) fail(`${path}.type must be one of: ${SEGMENT_TYPES.join(', ')}.`);
  if (!isFiniteNumber(value.startTime) || !isFiniteNumber(value.endTime)) {
    fail(`${path} needs numeric startTime and endTime.`);
  }
  if (value.startTime < 0) fail(`${path}.startTime cannot be negative.`);
  if (!(value.endTime > value.startTime)) fail(`${path}.endTime must be greater than startTime.`);
  if (!isOneOf(value.easing, EASINGS)) fail(`${path}.easing must be one of: ${EASINGS.join(', ')}.`);
  if (typeof value.smooth !== 'boolean') fail(`${path}.smooth must be true or false.`);
  if (!Array.isArray(value.waypoints)) fail(`${path}.waypoints must be an array.`);
  const waypoints = value.waypoints.map((wp, i) => parseVec2(wp, `${path}.waypoints[${i}]`));
  return {
    id: value.id,
    type: value.type,
    startTime: value.startTime,
    endTime: value.endTime,
    easing: value.easing,
    waypoints,
    smooth: value.smooth,
  };
}

function parseTrack(value: unknown, path: string, expectedSide: TeamSide): PlayerTrack {
  if (!isRecord(value)) fail(`${path} must be an object.`);
  if (!isNonEmptyString(value.id)) fail(`${path}.id must be a non-empty string.`);
  if (!isNonEmptyString(value.label)) fail(`${path}.label must be a non-empty string.`);
  if (!isOneOf(value.side, TEAM_SIDES)) fail(`${path}.side must be "offense" or "defense".`);
  if (value.side !== expectedSide) fail(`${path}.side must be "${expectedSide}".`);
  if (!isNonEmptyString(value.color)) fail(`${path}.color must be a hex color string.`);
  if (value.number !== undefined && !isFiniteNumber(value.number)) fail(`${path}.number must be a number.`);
  const startPos = parseVec2(value.startPos, `${path}.startPos`);
  if (!Array.isArray(value.segments)) fail(`${path}.segments must be an array.`);
  const segments = value.segments.map((seg, i) => parseSegment(seg, `${path}.segments[${i}]`));
  const track: PlayerTrack = {
    id: value.id,
    label: value.label,
    side: value.side,
    color: value.color,
    startPos,
    segments,
  };
  if (value.number !== undefined) track.number = value.number;
  return track;
}

function parseEvent(value: unknown, path: string): TimelineEvent {
  if (!isRecord(value)) fail(`${path} must be an object.`);
  if (!isNonEmptyString(value.id)) fail(`${path}.id must be a non-empty string.`);
  if (!isOneOf(value.type, EVENT_TYPES)) fail(`${path}.type must be one of: ${EVENT_TYPES.join(', ')}.`);
  if (!isFiniteNumber(value.time) || value.time < 0) fail(`${path}.time must be a number >= 0.`);
  return { id: value.id, type: value.type, time: value.time };
}

/** Validate an unknown value as a PlayDocument and return a clean copy. */
export function validatePlay(value: unknown): PlayParseResult {
  try {
    if (!isRecord(value)) fail('The JSON must be an object.');
    if (value.schemaVersion !== PLAY_SCHEMA_VERSION) {
      fail(`Unsupported schemaVersion ${JSON.stringify(value.schemaVersion)}. Expected ${PLAY_SCHEMA_VERSION}.`);
    }
    if (!isNonEmptyString(value.id)) fail('id must be a non-empty string.');
    if (!isNonEmptyString(value.name)) fail('name must be a non-empty string.');
    if (!isOneOf(value.category, CATEGORIES)) fail(`category must be one of: ${CATEGORIES.join(', ')}.`);
    if (value.unit !== undefined && !isOneOf(value.unit, UNITS)) fail(`unit must be one of: ${UNITS.join(', ')}.`);
    if (value.ballOn !== undefined && (!isFiniteNumber(value.ballOn) || value.ballOn < 1 || value.ballOn > 99)) {
      fail('ballOn must be a number from 1 to 99.');
    }
    if (!isOneOf(value.coverageTag, COVERAGE_TAGS)) fail(`coverageTag must be one of: ${COVERAGE_TAGS.join(', ')}.`);
    if (!isFiniteNumber(value.snapTime) || value.snapTime < 0) fail('snapTime must be a number >= 0.');
    if (!isFiniteNumber(value.duration) || value.duration <= 0) fail('duration must be a number > 0.');
    if (value.snapTime > value.duration) fail('snapTime must not be later than duration.');
    if (!Array.isArray(value.offense)) fail('offense must be an array of players.');
    if (!Array.isArray(value.defense)) fail('defense must be an array of players.');
    if (!Array.isArray(value.events)) fail('events must be an array.');

    const offense = value.offense.map((track, i) => parseTrack(track, `offense[${i}]`, 'offense'));
    const defense = value.defense.map((track, i) => parseTrack(track, `defense[${i}]`, 'defense'));

    const seen = new Set<string>();
    for (const track of [...offense, ...defense]) {
      if (seen.has(track.id)) fail(`Duplicate player id "${track.id}".`);
      seen.add(track.id);
    }

    const events = value.events.map((event, i) => parseEvent(event, `events[${i}]`));

    const reads = value.reads;
    if (reads !== undefined) {
      if (!Array.isArray(reads) || !reads.every((id) => offense.some((t) => t.id === id)) || new Set(reads).size !== reads.length) {
        fail('reads must list offense player ids, each at most once.');
      }
    }

    for (const key of ['goodAgainst', 'notes'] as const) {
      const text = value[key];
      if (text !== undefined && (typeof text !== 'string' || text.length > MAX_NOTE)) fail(`${key} must be text of at most ${MAX_NOTE} characters.`);
    }

    return {
      ok: true,
      play: {
        schemaVersion: PLAY_SCHEMA_VERSION,
        id: value.id,
        name: value.name,
        category: value.category,
        ...(value.unit !== undefined && { unit: value.unit }),
        ...(value.ballOn !== undefined && { ballOn: value.ballOn }),
        snapTime: value.snapTime,
        duration: value.duration,
        offense,
        defense,
        events,
        coverageTag: value.coverageTag,
        ...(reads !== undefined && { reads: [...(reads as string[])] }),
        ...(value.goodAgainst !== undefined && { goodAgainst: value.goodAgainst as string }),
        ...(value.notes !== undefined && { notes: value.notes as string }),
      },
    };
  } catch (error) {
    if (error instanceof PlayParseError) return { ok: false, error: error.message };
    return { ok: false, error: 'The play could not be validated.' };
  }
}

/** Parse JSON text (from a file or storage) into a PlayDocument or an error message. */
export function parsePlayJson(text: string): PlayParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The text is not valid JSON.' };
  }
  return validatePlay(value);
}

/** Pretty-printed JSON for export. */
export function serializePlay(play: PlayDocument): string {
  return JSON.stringify(play, null, 2);
}

/** File name for an exported play, e.g. "flood-cover-3.json". */
export function playFileName(play: PlayDocument): string {
  const slug = play.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'play'}.json`;
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Save the play to this browser. Returns false when storage is not available. */
export function savePlayToStorage(play: PlayDocument): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(PLAY_STORAGE_KEY, JSON.stringify(play));
    return true;
  } catch {
    return false;
  }
}

/** Load the auto-saved play. Returns null when nothing valid is stored. */
export function loadPlayFromStorage(): PlayDocument | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(PLAY_STORAGE_KEY);
    if (!raw) return null;
    const result = parsePlayJson(raw);
    return result.ok ? result.play : null;
  } catch {
    return null;
  }
}

/** Start a browser download of the play as a JSON file. Returns the file name. */
export function downloadPlayJson(play: PlayDocument): string {
  const fileName = playFileName(play);
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return fileName;
  }
  const blob = new Blob([serializePlay(play)], { type: 'application/json' });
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
