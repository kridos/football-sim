import { evaluatePlayAtTime } from '../sim/evaluate';
import { FIELD } from '../sim/units';
import { PLAY_SCHEMA_VERSION, type PlayDocument, type PlayerTrack, type Vec2 } from '../types/play';
import { makeTrack, type SegmentInit } from './trackBuilder';

/**
 * Man coverages from the playbook research reference, paired with every starter
 * concept so the library can be tested against man coverage:
 *
 *   Cover 1        four rush, five man underneath, free safety deep in the middle,
 *                  strong safety as a low-hole robber over the crossers.
 *   Cover 0        six rush (the four linemen plus both safeties), five man, no deep help.
 *   Double A Blitz six rush (the four linemen plus both inside linebackers), five man behind.
 *
 * Man defenders do not have fixed routes. Each defender is assigned to one
 * offensive player and his route is generated from that player's track: he
 * stays on the inside hip (inside leverage), trails by a set distance once
 * the receiver gets past him, and never crosses his cushion depth toward the
 * line of scrimmage. That works for every concept, including pre-snap motion.
 *
 * Coordinates are field yards: LOS = 0, +Z = downfield, +X = offense's left.
 * Timings are local to a play that snaps at t = 2.0 s and ends at t = 6.0 s.
 */

export type ManCoverageId = 'Cover 1' | 'Cover 0' | 'Double A Blitz';

type CoveredId = 'wr1' | 'wr2' | 'wr3' | 'te' | 'rb';

export interface ManSpec {
  id: string;
  label: string;
  number: number;
  /** Offensive player this defender covers. */
  covers: CoveredId;
  /** Yards on the inside hip (toward the middle of the field). */
  inside: number;
  /** Yards behind the receiver once the receiver is past the defender's cushion. */
  trail: number;
  /** Cushion depth: the defender does not go closer to the LOS than this. */
  floor: number;
}

const MAX_X = FIELD.halfWidthYds - 0.35;

const round2 = (n: number): number => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Rushers.
// ---------------------------------------------------------------------------

/** Four-man line rush. Same arcs in every man coverage. */
function fourManRush(): PlayerTrack[] {
  return [
    makeTrack('de1', 'DE1', 'defense', 91, [4.2, 0.9], [
      { type: 'blitz', start: 2.0, end: 3.4, at: [[5.2, 0.2], [6.4, -2.0], [5.6, -5.0], [3.0, -7.6]], easing: 'linear', smooth: false },
      { type: 'blitz', start: 3.4, end: 4.8, at: [[1.9, -8.5]], easing: 'easeOut', smooth: false },
    ]),
    makeTrack('dt1', 'DT1', 'defense', 95, [1.6, 1.0], [
      { type: 'blitz', start: 2.0, end: 3.2, at: [[1.8, -0.6], [1.5, -2.8], [1.6, -3.2]], easing: 'linear', smooth: false },
      { type: 'blitz', start: 3.2, end: 4.6, at: [[1.6, -3.4]], easing: 'easeOut', smooth: false },
    ]),
    makeTrack('dt2', 'DT2', 'defense', 99, [-1.6, 1.0], [
      { type: 'blitz', start: 2.0, end: 3.2, at: [[-1.8, -0.6], [-1.5, -2.8], [-0.9, -3.2]], easing: 'linear', smooth: false },
      { type: 'blitz', start: 3.2, end: 4.6, at: [[-0.7, -3.4]], easing: 'easeOut', smooth: false },
    ]),
    makeTrack('de2', 'DE2', 'defense', 93, [-4.2, 0.9], [
      { type: 'blitz', start: 2.0, end: 3.4, at: [[-5.2, 0.2], [-6.4, -2.0], [-5.4, -5.0], [-2.6, -7.8]], easing: 'linear', smooth: false },
      { type: 'blitz', start: 3.4, end: 4.9, at: [[-1.9, -8.7]], easing: 'easeOut', smooth: false },
    ]),
  ];
}

/** Cover 0 safety blitz: the free safety (+X side) or strong safety (-X side) comes off the edge. */
function safetyBlitz(id: 'fs' | 'ss', number: number, side: 1 | -1): PlayerTrack {
  const label = id.toUpperCase();
  const startX = 8.6 * side;
  return makeTrack(id, label, 'defense', number, [startX, 15.5], [
    { type: 'blitz', start: 2.0, end: 2.8, at: [[startX - 1.2 * side, 8.2]], easing: 'linear', smooth: false },
    { type: 'blitz', start: 2.8, end: 3.5, at: [[6.6 * side, 2.4], [4.4 * side, -1.0]], easing: 'linear', smooth: false },
    { type: 'blitz', start: 3.5, end: 4.2, at: [[2.0 * side, -6.2], [0.9 * side, -7.9]], easing: 'linear', smooth: false },
    { type: 'blitz', start: 4.2, end: 5.0, at: [[0.4 * side, -8.4]], easing: 'easeOut', smooth: false },
  ]);
}

/** Inside linebacker A-gap blitz. `side` 1 = left guard (LB1), -1 = right guard (LB2). */
function insideBlitz(id: 'lb1' | 'lb2', number: number, side: 1 | -1): PlayerTrack {
  const label = id.toUpperCase();
  const startX = side === 1 ? 6.6 : 0.4;
  const lane = side === 1 ? 0.8 : -0.6;
  return makeTrack(id, label, 'defense', number, [startX, 4.6 + (side === 1 ? 0 : 0.6)], [
    { type: 'blitz', start: 2.0, end: 2.6, at: [[(startX + lane) / 2 - 0.4 * side, 2.0]], easing: 'linear', smooth: false },
    { type: 'blitz', start: 2.6, end: 3.2, at: [[lane, -1.0]], easing: 'linear', smooth: false },
    { type: 'blitz', start: 3.2, end: 4.0, at: [[lane - 0.1, -6.4]], easing: 'linear', smooth: false },
    { type: 'blitz', start: 4.0, end: 4.8, at: [[lane - 0.3, -8.3]], easing: 'easeOut', smooth: false },
  ]);
}

/** Cover 1 free safety: deep middle help, then settle on the deep ball. */
function freeSafetyDeep(duration: number): PlayerTrack {
  const end = Math.min(duration, 5.2);
  return makeTrack('fs', 'FS', 'defense', 31, [8.6, 15.5], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[2.6, 18.4], [0.6, 20.8]], easing: 'linear' },
    { type: 'zone', start: 3.4, end, at: [[0.2, 22.0]], easing: 'easeOut' },
  ]);
}

/** Cover 1 strong safety: robs the low hole, sitting over the crossers at 9-10 yards. */
function lowHoleRobber(duration: number): PlayerTrack {
  const end = Math.min(duration, 5.4);
  return makeTrack('ss', 'SS', 'defense', 27, [-8.6, 15.5], [
    { type: 'zone', start: 2.0, end: 3.0, at: [[-5.6, 11.0], [-2.4, 9.2]], easing: 'linear' },
    { type: 'zone', start: 3.0, end: 4.2, at: [[-0.8, 9.6], [0.4, 10.2]], easing: 'linear' },
    { type: 'zone', start: 4.2, end, at: [[1.0, 10.6]], easing: 'easeOut' },
  ]);
}

// ---------------------------------------------------------------------------
// Man assignments.
// ---------------------------------------------------------------------------

/**
 * Cover 1 and Cover 0 use the same five man defenders. Cover 0 presses the
 * corners at the line; Cover 1 corners play off with a 7-yard cushion.
 */
function fiveManSpecs(press: boolean): ManSpec[] {
  const corner = press
    ? { inside: 0.8, trail: 0.4, floor: 0.5 }
    : { inside: 1.4, trail: 0.8, floor: 6.2 };
  return [
    { id: 'cb1', label: 'CB1', number: 21, covers: 'wr1', ...corner },
    { id: 'cb2', label: 'CB2', number: 24, covers: 'wr2', ...corner },
    { id: 'lb3', label: 'LB3', number: 52, covers: 'wr3', inside: 1.0, trail: 0.6, floor: 2.6 },
    { id: 'lb1', label: 'LB1', number: 54, covers: 'te', inside: 1.0, trail: 0.6, floor: 2.6 },
    { id: 'lb2', label: 'LB2', number: 47, covers: 'rb', inside: 0.8, trail: 0.6, floor: 3.2 },
  ];
}

/**
 * Double A Blitz sends both inside linebackers. The two safeties walk down to
 * play man on the tight end and the back; the corners play off-man.
 */
function doubleASpecs(): ManSpec[] {
  return [
    { id: 'cb1', label: 'CB1', number: 21, covers: 'wr1', inside: 1.4, trail: 0.8, floor: 6.2 },
    { id: 'cb2', label: 'CB2', number: 24, covers: 'wr2', inside: 1.4, trail: 0.8, floor: 6.2 },
    { id: 'lb3', label: 'LB3', number: 52, covers: 'wr3', inside: 1.0, trail: 0.6, floor: 2.6 },
    { id: 'ss', label: 'SS', number: 27, covers: 'te', inside: 0.8, trail: 0.5, floor: 2.8 },
    { id: 'fs', label: 'FS', number: 31, covers: 'rb', inside: 0.8, trail: 0.5, floor: 3.2 },
  ];
}

/**
 * Who covers whom in a saved play, by defender id. Read from the coverage name, so plays that
 * were saved or copied keep their matchups. Defenders sent on a blitz cover nobody.
 */
export function manAssignments(play: PlayDocument): Map<string, ManSpec> {
  const tag = play.coverageTag;
  const specs =
    tag === 'Blitz' ? doubleASpecs() : tag === 'Cover 0' || tag === 'Cover 1' || tag === 'Man' ? fiveManSpecs(tag === 'Cover 0') : [];
  return new Map(
    specs
      .filter((spec) => {
        const defender = play.defense.find((t) => t.id === spec.id);
        return defender?.segments.every((s) => s.type !== 'blitz') && play.offense.some((t) => t.id === spec.covers);
      })
      .map((spec) => [spec.id, spec]),
  );
}

/** Redraw the man defenders' paths after a route was edited, so the lines match what they do. */
export function redrawManTracks(play: PlayDocument): PlayDocument {
  const specs = manAssignments(play);
  if (specs.size === 0) return play;
  return {
    ...play,
    defense: play.defense.map((track) => {
      const spec = specs.get(track.id);
      if (!spec) return track;
      const { startPos, segments } = manTrack(spec, { ...play, defense: [] }, play.snapTime, play.duration);
      return { ...track, startPos, segments };
    }),
  };
}

/** Defender spot for one receiver position: inside hip, trailing, never past the cushion. */
export function manSpot(x: number, z: number, spec: ManSpec): Vec2 {
  const side = x >= 0 ? 1 : -1;
  const defX = Math.min(MAX_X, Math.max(-MAX_X, x - side * spec.inside));
  const defZ = Math.max(z - spec.trail, spec.floor);
  return [round2(defX), round2(defZ)];
}

const SAMPLE_STEP = 0.25;

/** Sample times in (from, to]: every `step` seconds plus the end time. */
function sampleTimes(from: number, to: number, step: number): number[] {
  const times: number[] = [];
  for (let t = from + step; t < to - 1e-6; t += step) times.push(round2(t));
  times.push(round2(to));
  return times;
}

/**
 * Build one man defender's track from the route of the player he covers.
 * The defender gets the same time windows as the receiver: one segment before
 * the snap and one for each receiver segment after the snap. Each segment is
 * a polyline through the receiver's positions plus the leverage offset, so
 * the defender moves with his man even when the receiver stands still.
 */
function manTrack(spec: ManSpec, scout: PlayDocument, snapTime: number, duration: number): PlayerTrack {
  const covered = scout.offense.find((track) => track.id === spec.covers);
  const posAt = (t: number): Vec2 => {
    const player = evaluatePlayAtTime(scout, t).players.find((p) => p.id === spec.covers);
    return player ? manSpot(player.x, player.z, spec) : [0, spec.floor];
  };

  const start = posAt(0);
  const segs: SegmentInit[] = [];

  // Pre-snap: follow the covered player's motion (or hold the cushion).
  segs.push({
    type: 'zone',
    start: 0,
    end: snapTime,
    at: sampleTimes(0, snapTime, SAMPLE_STEP).map(posAt),
    easing: 'linear',
    smooth: false,
  });

  // Live: one defender segment for each receiver segment after the snap.
  const live = [...(covered?.segments ?? [])]
    .filter((seg) => seg.endTime > snapTime)
    .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  for (const seg of live) {
    const from = Math.max(seg.startTime, snapTime);
    const to = Math.min(seg.endTime, duration);
    if (!(to > from)) continue;
    segs.push({
      type: 'zone',
      start: from,
      end: to,
      at: sampleTimes(from, to, SAMPLE_STEP).map(posAt),
      easing: 'linear',
      smooth: false,
    });
  }

  return makeTrack(spec.id, spec.label, 'defense', spec.number, start, segs);
}

/**
 * Build the 11 defensive tracks for a man coverage against one offense.
 * `offense` is the same 11 tracks that go into the play document.
 */
export function buildManDefense(
  coverage: ManCoverageId,
  offense: PlayerTrack[],
  snapTime: number,
  duration: number,
): PlayerTrack[] {
  const scout: PlayDocument = {
    schemaVersion: PLAY_SCHEMA_VERSION,
    id: 'man-scout',
    name: 'Man scout',
    category: 'pass',
    snapTime,
    duration,
    offense,
    defense: [],
    events: [],
    coverageTag: 'Custom',
  };

  const specs = coverage === 'Double A Blitz' ? doubleASpecs() : fiveManSpecs(coverage === 'Cover 0');
  const rushers: PlayerTrack[] =
    coverage === 'Double A Blitz'
      ? [...fourManRush(), insideBlitz('lb1', 54, 1), insideBlitz('lb2', 47, -1)]
      : coverage === 'Cover 0'
        ? [...fourManRush(), safetyBlitz('fs', 31, 1), safetyBlitz('ss', 27, -1)]
        : fourManRush();
  const deep = coverage === 'Cover 1' ? [freeSafetyDeep(duration), lowHoleRobber(duration)] : [];

  return [...rushers, ...specs.map((spec) => manTrack(spec, scout, snapTime, duration)), ...deep];
}
