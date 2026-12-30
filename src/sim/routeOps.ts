import type { PlayDocument, PlayerTrack, Vec2 } from '../types/play';
import { FIELD } from './units';

/**
 * Pure play-editing helpers: move a waypoint, flip left/right, duplicate.
 *
 * Every edit returns a new PlayDocument (or the same object when nothing
 * changed). The route-curve cache in evaluate.ts is keyed by document object,
 * so a new object rebuilds only the curves it needs.
 */

export interface RouteBounds {
  /** Waypoints stay within +/- this many yards of the field center. */
  maxAbsX: number;
  minZ: number;
  maxZ: number;
}

/** Waypoints stay on the field surface, half a yard inside every line. Rounded to 0.01 yards. */
export const ROUTE_BOUNDS: RouteBounds = {
  maxAbsX: Math.round((FIELD.halfWidthYds - 0.5) * 100) / 100, // 26.17
  minZ: FIELD.offenseEndZoneBackZ + 0.5, // -9.5
  maxZ: FIELD.defenseEndZoneBackZ - 0.5, // 109.5
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Clamp a field point into the bounds and round it to 0.01 yards. */
export function clampFieldPoint(point: Vec2, bounds: RouteBounds = ROUTE_BOUNDS): Vec2 {
  const rawX = Number.isFinite(point[0]) ? point[0] : 0;
  const rawZ = Number.isFinite(point[1]) ? point[1] : 0;
  const x = round2(Math.min(bounds.maxAbsX, Math.max(-bounds.maxAbsX, rawX)));
  const z = round2(Math.min(bounds.maxZ, Math.max(bounds.minZ, rawZ)));
  return [x === 0 ? 0 : x, z === 0 ? 0 : z];
}

/**
 * Move one waypoint of one segment to a field position [x, z]. The point is
 * clamped to the field. Returns the same document when the index is invalid
 * or the waypoint did not move.
 */
export function updateWaypointInPlay(
  play: PlayDocument,
  playerId: string,
  segmentId: string,
  waypointIndex: number,
  point: Vec2,
  bounds: RouteBounds = ROUTE_BOUNDS,
): PlayDocument {
  if (!Number.isInteger(waypointIndex) || waypointIndex < 0) return play;
  const next = clampFieldPoint(point, bounds);
  let anyChanged = false;

  const editTracks = (tracks: PlayerTrack[]): PlayerTrack[] => {
    let tracksChanged = false;
    const out = tracks.map((track) => {
      if (track.id !== playerId) return track;
      let trackChanged = false;
      const segments = track.segments.map((segment) => {
        if (segment.id !== segmentId) return segment;
        const old = segment.waypoints[waypointIndex];
        if (!old) return segment;
        if (old[0] === next[0] && old[1] === next[1]) return segment;
        trackChanged = true;
        const waypoints = segment.waypoints.map((wp, i) => (i === waypointIndex ? next : wp));
        return { ...segment, waypoints };
      });
      if (!trackChanged) return track;
      tracksChanged = true;
      return { ...track, segments };
    });
    if (tracksChanged) anyChanged = true;
    return tracksChanged ? out : tracks;
  };

  const offense = editTracks(play.offense);
  const defense = editTracks(play.defense);
  return anyChanged ? { ...play, offense, defense } : play;
}

const mirrorX = (point: Vec2): Vec2 => [point[0] === 0 ? 0 : -point[0], point[1]];

function cloneTracks(tracks: PlayerTrack[]): PlayerTrack[] {
  return tracks.map((track) => ({
    ...track,
    startPos: [track.startPos[0], track.startPos[1]],
    segments: track.segments.map((segment) => ({
      ...segment,
      waypoints: segment.waypoints.map((wp) => [wp[0], wp[1]] as Vec2),
    })),
  }));
}

/**
 * Mirror the whole play left/right: every alignment and every waypoint gets
 * x -> -x. Offense and defense both flip, so the matchup stays the same.
 */
export function flipPlayHorizontal(play: PlayDocument): PlayDocument {
  const flip = (tracks: PlayerTrack[]): PlayerTrack[] =>
    tracks.map((track) => ({
      ...track,
      startPos: mirrorX(track.startPos),
      segments: track.segments.map((segment) => ({
        ...segment,
        waypoints: segment.waypoints.map(mirrorX),
      })),
    }));
  return { ...play, offense: flip(play.offense), defense: flip(play.defense) };
}

/** Generate a new unique play id. */
export function createPlayId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return `play-${c.randomUUID()}`;
  return `play-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Deep-copy a play under a new id with " (copy)" added to the name. */
export function duplicatePlay(play: PlayDocument, newId: string = createPlayId()): PlayDocument {
  return {
    ...play,
    id: newId,
    name: `${play.name} (copy)`,
    offense: cloneTracks(play.offense),
    defense: cloneTracks(play.defense),
    events: play.events.map((event) => ({ ...event })),
  };
}
