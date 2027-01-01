import { manAssignments, redrawManTracks } from '../data/manCoverages';
import { isEligibleReceiver, playReads, withRead } from '../data/reads';
import { playUnit, type EasingName, type PlayDocument, type PlayerTrack, type SegmentType, type Vec2 } from '../types/play';
import { ROUTE_BOUNDS, clampFieldPoint, updateWaypointInPlay } from './routeOps';
import { MIN_SEGMENT_SECONDS } from './timelineOps';

/**
 * Changing the shape of a route: add, remove, bend and replace its points.
 *
 * A route is edited as one list of points. A point is a sharp break (the saved
 * segment ends there) or part of a curve (a spline runs through it). The list
 * is turned back into segments after each edit.
 */

export interface RoutePoint {
  at: Vec2;
  /** When the player gets there, in play seconds. */
  time: number;
  /** true: the route bends through this point. false: it breaks here. */
  curve: boolean;
  /** Seconds the player stands still before he sets off for this point. */
  wait: number;
  type: SegmentType;
  easing: EasingName;
  /** Where the point is saved, for updateWaypointInPlay. */
  segmentId: string;
  index: number;
}

const BREAK_SPEED = 7;
const STEM_SPEED = 8;
/** Two points closer than this cannot be told apart on the diagram. */
const MIN_GAP_YDS = 1;

const gap = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ms = (value: number): number => Math.round(value * 1000) / 1000;

export function routePoints(track: PlayerTrack): RoutePoint[] {
  const out: RoutePoint[] = [];
  let from = track.startPos;
  let prevEnd = 0;
  const segments = track.segments
    .filter((s) => s.waypoints.length > 0 && s.endTime > s.startTime)
    .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  for (const seg of segments) {
    const start = Math.max(seg.startTime, prevEnd);
    const legs = seg.waypoints.map((wp, i) => gap(wp, i ? seg.waypoints[i - 1] : from));
    const total = legs.reduce((a, b) => a + b, 0) || 1;
    let run = 0;
    seg.waypoints.forEach((at, index) => {
      run += legs[index];
      const last = index === seg.waypoints.length - 1;
      out.push({
        at,
        time: last ? seg.endTime : start + (seg.endTime - start) * (run / total),
        curve: seg.smooth && !last,
        wait: index === 0 ? start - prevEnd : 0,
        type: seg.type,
        easing: seg.smooth || seg.waypoints.length === 1 ? seg.easing : 'linear',
        segmentId: seg.id,
        index,
      });
    });
    from = seg.waypoints[seg.waypoints.length - 1];
    prevEnd = seg.endTime;
  }
  return out;
}

function toSegments(trackId: string, points: RoutePoint[]): PlayerTrack['segments'] {
  const segments: PlayerTrack['segments'] = [];
  let waypoints: Vec2[] = [];
  let start = 0;
  let prevEnd = 0;
  points.forEach((p, i) => {
    if (waypoints.length === 0) start = prevEnd + p.wait;
    waypoints.push(p.at);
    if (p.curve && i < points.length - 1) return;
    prevEnd = Math.max(p.time, start + MIN_SEGMENT_SECONDS);
    segments.push({
      id: `${trackId}-s${segments.length + 1}`,
      type: p.type,
      startTime: ms(start),
      endTime: ms(prevEnd),
      easing: p.easing,
      waypoints,
      smooth: true,
    });
    waypoints = [];
  });
  return segments;
}

const findTrack = (play: PlayDocument, id: string): PlayerTrack | undefined =>
  [...play.offense, ...play.defense].find((t) => t.id === id);

const withTrack = (play: PlayDocument, next: PlayerTrack): PlayDocument => ({
  ...play,
  [next.side]: play[next.side].map((t) => (t.id === next.id ? next : t)),
});

/** Put new points on a player. The play gets longer if the route needs the time. */
function withPoints(play: PlayDocument, track: PlayerTrack, points: RoutePoint[]): PlayDocument {
  const segments = toSegments(track.id, points);
  const end = segments.at(-1)?.endTime ?? 0;
  return { ...withTrack(play, { ...track, segments }), duration: Math.max(play.duration, ms(end + 0.3)) };
}

/** When the player sets off for point k. */
const legStart = (points: RoutePoint[], k: number): number => (points[k - 1]?.time ?? 0) + points[k].wait;

/** Add a point on the way to point k. It bends if that part of the route is a curve, and breaks if it is straight. */
export function addPoint(play: PlayDocument, id: string, k: number, at: Vec2): PlayDocument {
  const track = findTrack(play, id);
  const points = track ? routePoints(track) : [];
  const next = points[k];
  if (!track || !next) return play;
  const before = gap(at, points[k - 1]?.at ?? track.startPos);
  const share = before / (before + gap(at, next.at) || 1);
  const start = legStart(points, k);
  const curve = Boolean(points[k - 1]?.curve || next.curve);
  points.splice(k, 1, { ...next, at: clampFieldPoint(at), time: start + (next.time - start) * share, curve, easing: curve ? next.easing : 'linear' }, { ...next, wait: 0 });
  return withPoints(play, track, points);
}

/** Carry the route on for five yards past its end, ready to be dragged. */
export function extendRoute(play: PlayDocument, id: string): PlayDocument {
  const track = findTrack(play, id);
  if (!track) return play;
  const points = routePoints(track);
  const before = (): Vec2 => points.at(-2)?.at ?? track.startPos;
  let last = points.at(-1);
  // Many routes end by slowing down on the spot. Carrying on from there would make him stop first.
  if (last && points.length > 1 && last.type !== 'motion' && points.at(-2)!.type !== 'motion') {
    const yards = gap(last.at, before());
    if (yards < 2 && yards / (last.time - legStart(points, points.length - 1)) < 2.5) {
      points.pop();
      last = points.at(-1);
    }
  }
  const from = last?.at ?? track.startPos;
  const live = last && last.type !== 'motion' ? last : undefined;
  const run = live ? gap(from, before()) : 0;
  const dir: Vec2 = live && run > 0.1 ? [(from[0] - before()[0]) / run, (from[1] - before()[1]) / run] : [0, 1];
  let at = clampFieldPoint([from[0] + dir[0] * 5, from[1] + dir[1] * 5]);
  // Already at the sideline: turn up the field. At the back of the end zone: turn to the middle.
  if (gap(at, from) < MIN_GAP_YDS) at = clampFieldPoint([from[0], from[1] + 5]);
  if (gap(at, from) < MIN_GAP_YDS) at = clampFieldPoint([from[0] - (Math.sign(from[0]) || 1) * 5, from[1]]);
  const start = Math.max(play.snapTime, last?.time ?? 0);
  const type = live?.type ?? (track.side === 'defense' ? 'zone' : isEligibleReceiver(id) ? 'stem' : 'block');
  if (last) points[points.length - 1] = { ...last, curve: false };
  points.push({ at, time: start + gap(at, from) / BREAK_SPEED, curve: false, wait: start - (last?.time ?? 0), type: type === 'stem' && live ? 'break' : type, easing: 'linear', segmentId: '', index: 0 });
  return withPoints(play, track, points);
}

export function removePoint(play: PlayDocument, id: string, k: number): PlayDocument {
  const track = findTrack(play, id);
  const points = track ? routePoints(track) : [];
  const gone = points[k];
  if (!track || !gone) return play;
  const next = points[k + 1];
  if (next) {
    // A route after motion still starts at the snap.
    const wait = gone.type === 'motion' && next.type !== 'motion' ? legStart(points, k + 1) - (points[k - 1]?.time ?? 0) : gone.wait;
    points[k + 1] = { ...next, wait };
  }
  points.splice(k, 1);
  const prev = points[k - 1];
  if (prev?.curve && !canCurve(points, k - 1)) points[k - 1] = { ...prev, curve: false };
  return withPoints(play, track, points);
}

/** The first and last moves stand alone: a route cannot bend through its end, or from motion into the play. */
export function canCurve(points: RoutePoint[], k: number): boolean {
  const next = points[k + 1];
  return Boolean(next) && (points[k].type === 'motion') === (next.type === 'motion') && next.wait < 0.05;
}

export function setCurve(play: PlayDocument, id: string, k: number, curve: boolean): PlayDocument {
  const track = findTrack(play, id);
  const points = track ? routePoints(track) : [];
  if (!track || !points[k] || points[k].curve === curve || (curve && !canCurve(points, k))) return play;
  points[k] = { ...points[k], curve, easing: 'linear' };
  return withPoints(play, track, points);
}

export function movePoint(play: PlayDocument, id: string, k: number, at: Vec2): PlayDocument {
  const track = findTrack(play, id);
  const point = track && routePoints(track)[k];
  return point ? updateWaypointInPlay(play, id, point.segmentId, point.index, at) : play;
}

/** The ball starts with these two, and kicks depend on where everybody stands. A man defender lines up on his man. */
export const canMovePlayer = (play: PlayDocument, id: string): boolean =>
  id !== 'c' && id !== 'qb' && playUnit(play) !== 'special' && !manAssignments(play).has(id);

/** Line a player up somewhere else. His route goes with him, and both stay on the field and on their side of the ball. */
export function movePlayer(play: PlayDocument, id: string, to: Vec2): PlayDocument {
  const track = findTrack(play, id);
  if (!track || !canMovePlayer(play, id)) return play;
  const [x, z] = track.startPos;
  const all = [track.startPos, ...track.segments.flatMap((s) => s.waypoints)];
  const xs = all.map((p) => p[0]);
  const zs = all.map((p) => p[1]);
  const limit = (v: number, lo: number, hi: number) => Math.min(Math.max(v, Math.min(lo, 0)), Math.max(hi, 0));
  const offense = track.side === 'offense';
  const dx = limit(to[0] - x, -ROUTE_BOUNDS.maxAbsX - Math.min(...xs), ROUTE_BOUNDS.maxAbsX - Math.max(...xs));
  const dz = limit(
    to[1] - z,
    Math.max(ROUTE_BOUNDS.minZ - Math.min(...zs), offense ? -Infinity : 0.9 - z),
    Math.min(ROUTE_BOUNDS.maxZ - Math.max(...zs), offense ? -0.45 - z : Infinity),
  );
  if (Math.abs(dx) < 0.005 && Math.abs(dz) < 0.005) return play;
  const shift = (p: Vec2): Vec2 => clampFieldPoint([p[0] + dx, p[1] + dz]);
  return withTrack(play, { ...track, startPos: shift(track.startPos), segments: track.segments.map((s) => ({ ...s, waypoints: s.waypoints.map(shift) })) });
}

// ------------------------------------------------------------- ready-made routes

/** [yards toward the sideline, yards past the line, curve through it] */
type Step = readonly [number, number, boolean?];

export interface ReadyRoute {
  id: string;
  name: string;
  hint: string;
  steps: readonly Step[];
}

const RECEIVER_ROUTES: readonly ReadyRoute[] = [
  { id: 'flat', name: 'Flat', hint: 'Bends out to the sideline, a few yards deep', steps: [[2, 1.5, true], [7, 3]] },
  { id: 'slant', name: 'Slant', hint: 'Three steps, then a sharp cut inside', steps: [[0, 3], [-7, 8]] },
  { id: 'drag', name: 'Drag', hint: 'Runs across the field just past the line', steps: [[-2, 3, true], [-16, 5]] },
  { id: 'hitch', name: 'Hitch', hint: 'Six yards, then stops and turns back', steps: [[0, 6], [-0.8, 4.8]] },
  { id: 'curl', name: 'Curl', hint: 'Twelve yards, then curls back inside', steps: [[0, 11, true], [-1, 12, true], [-2, 10]] },
  { id: 'comeback', name: 'Comeback', hint: 'Fifteen yards, then back to the sideline', steps: [[0, 15], [3, 12]] },
  { id: 'out', name: 'Out', hint: 'Ten yards, then square to the sideline', steps: [[0, 10], [7, 10]] },
  { id: 'in', name: 'In', hint: 'Ten yards, then square across the middle', steps: [[0, 10], [-12, 10]] },
  { id: 'corner', name: 'Corner', hint: 'Ten yards, then deep to the sideline', steps: [[0, 10], [7, 19]] },
  { id: 'post', name: 'Post', hint: 'Ten yards, then deep to the middle', steps: [[0, 10], [-6, 20]] },
  { id: 'go', name: 'Go', hint: 'Straight down the field', steps: [[0, 12, true], [0, 26]] },
  { id: 'wheel', name: 'Wheel', hint: 'Bends out to the flat, then turns up the sideline', steps: [[3, 1, true], [6, 4, true], [6.5, 20]] },
  { id: 'block', name: 'Block', hint: 'Stays in to protect the quarterback', steps: [[0, 0]] },
];

/** Zones are places on the field, not moves: [yards from the middle, yards past the line]. */
const DEFENDER_JOBS: readonly ReadyRoute[] = [
  { id: 'zone-flat', name: 'Flat zone', hint: 'Guards the short area by the sideline', steps: [[18, 5]] },
  { id: 'zone-curl', name: 'Curl zone', hint: 'Guards ten yards deep, outside the hash', steps: [[11, 10]] },
  { id: 'zone-hook', name: 'Hook zone', hint: 'Guards ten yards deep, near the middle', steps: [[4, 10]] },
  { id: 'zone-half', name: 'Deep half', hint: 'Guards everything deep on one side', steps: [[13, 20]] },
  { id: 'zone-third', name: 'Deep third', hint: 'Guards deep along the sideline', steps: [[18, 20]] },
  { id: 'zone-middle', name: 'Deep middle', hint: 'Guards deep down the middle', steps: [[0, 21]] },
  { id: 'rush', name: 'Rush', hint: 'Goes after the quarterback', steps: [[0, -7]] },
];

/** The man this defender covers in this defense, even while he is set to rush. */
export function manFor(play: PlayDocument, id: string): string | null {
  const idle = { ...play, defense: play.defense.map((t) => (t.id === id ? { ...t, segments: [] } : t)) };
  return manAssignments(idle).get(id)?.covers ?? null;
}

/** What can be picked for a player in one click. */
export function readyRoutes(play: PlayDocument, id: string): readonly ReadyRoute[] {
  const track = findTrack(play, id);
  if (!track || playUnit(play) === 'special') return [];
  if (track.side === 'offense') return isEligibleReceiver(id) ? RECEIVER_ROUTES : [];
  const covers = manFor(play, id);
  if (!covers) return DEFENDER_JOBS;
  const man = findTrack(play, covers)?.label ?? covers;
  return [{ id: 'man', name: `Cover ${man}`, hint: `Follows ${man} wherever he goes`, steps: [] }, DEFENDER_JOBS.at(-1)!];
}

/** Replace a player's route with a ready-made one. Motion before the snap stays. */
export function applyReadyRoute(play: PlayDocument, id: string, routeId: string): PlayDocument {
  const track = findTrack(play, id);
  const route = readyRoutes(play, id).find((r) => r.id === routeId);
  if (!track || !route) return play;
  const motion = routePoints(track).filter((p) => p.type === 'motion');
  const from = motion.at(-1)?.at ?? track.startPos;
  const out = Math.sign(from[0]) || 1;
  const defense = track.side === 'defense';
  let prev = from;
  let time = Math.max(play.snapTime, motion.at(-1)?.time ?? 0);
  const points = route.steps.map(([across, deep, curve = false], i): RoutePoint => {
    const last = i === route.steps.length - 1;
    const block = routeId === 'block';
    const at = clampFieldPoint(block ? [from[0], from[1] - 0.6] : [defense ? out * across : from[0] + out * across, deep]);
    const wait = i === 0 ? time - (motion.at(-1)?.time ?? 0) : 0;
    time += block ? 1 : gap(at, prev) / (last ? BREAK_SPEED : STEM_SPEED);
    prev = at;
    return { at, time, curve, wait, type: block ? 'block' : routeId === 'rush' ? 'blitz' : defense ? 'zone' : last && route.steps.length > 1 ? 'break' : 'stem', easing: 'linear', segmentId: '', index: 0 };
  });
  const next = redrawManTracks(withPoints(play, track, [...motion, ...points]));
  // Nobody throws to a blocker.
  return routeId === 'block' && play.category !== 'run' && playReads(play).includes(id) ? withRead(next, id, null) : next;
}
