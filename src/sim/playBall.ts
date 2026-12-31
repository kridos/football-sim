import { ballOnYard, type PlayDocument, type Vec3 } from '../types/play';
import { evaluateWithContact, type ContactPlayerFrame } from './contact';
import { FIELD, clamp, lerp } from './units';

/**
 * Where the ball is in the Studio replay, in field yards.
 *
 * Play documents do not store a ball path, so it is worked out from the play:
 * snap, then a throw to the most open receiver, a handoff to the back who
 * crosses the quarterback, or a kick. GameSim has its own live ball.
 */

const GRAVITY_YDS = 9.81 / 0.9144;
const PASS_SPEED = 26;
const HAND_HEIGHT = 1.25;

interface Leg {
  start: number;
  end: number;
  /** Player who receives the ball, or a fixed spot. */
  to: string | Vec3;
}

interface BallPlan {
  spot: Vec3;
  legs: Leg[];
}

const cache = new WeakMap<PlayDocument, BallPlan>();

const playersAt = (play: PlayDocument, t: number): Map<string, ContactPlayerFrame> =>
  new Map(evaluateWithContact(play, t).players.map((p) => [p.id, p]));

function hands(play: PlayDocument, id: string, t: number): Vec3 {
  const p = playersAt(play, t).get(id);
  if (!p) return [0, HAND_HEIGHT, 0];
  // The holder on a field goal puts the ball on the turf.
  if (id === 'h') return [p.x, 0.17, p.z + 0.35];
  return [p.x + Math.sin(p.yaw) * 0.3, HAND_HEIGHT, p.z + Math.cos(p.yaw) * 0.3];
}

/** The receiver with the most room around him just after the release. */
function openReceiver(play: PlayDocument, release: number): string | null {
  const players = [...playersAt(play, release + 0.8).values()];
  const defenders = players.filter((p) => p.side === 'defense');
  let best: string | null = null;
  let bestRoom = -1;
  for (const p of players) {
    if (p.side !== 'offense' || p.id === 'qb' || p.segmentType === 'block' || p.segmentType === null) continue;
    if (play.category === 'screen' && p.id !== 'rb') continue;
    const room = Math.min(...defenders.map((d) => Math.hypot(d.x - p.x, d.z - p.z)));
    if (room > bestRoom) {
      bestRoom = room;
      best = p.id;
    }
  }
  return best;
}

function buildPlan(play: PlayDocument): BallPlan {
  const time = (type: string) => play.events.find((e) => e.type === type)?.time;
  const ids = new Set(play.offense.map((p) => p.id));
  const legs: Leg[] = [];
  const spot: Vec3 = [0, 0.17, 0];
  const kick = time('KICK');
  const holder = ['qb', 'p', 'h'].find((id) => ids.has(id));

  if (holder) {
    const [x, , z] = hands(play, holder, play.snapTime);
    legs.push({ start: play.snapTime, end: play.snapTime + Math.max(0.12, Math.hypot(x, z) / 18), to: holder });
  }

  if (kick !== undefined) {
    if (ids.has('h')) {
      // Field goal: over the middle of the crossbar.
      const goalZ = FIELD.defenseEndZoneBackZ - ballOnYard(play);
      legs.push({ start: kick, end: kick + 1.7, to: [0, FIELD.goalPostCrossbarYds + 2.5, goalZ] });
    } else {
      const returner = play.defense.find((p) => p.id === 'ret');
      const kicker = play.offense.find((p) => p.id === 'p' || p.id === 'k');
      if (returner) {
        const yards = returner.startPos[1] - (kicker?.id === 'p' ? kicker.startPos[1] : 0);
        legs.push({ start: kick, end: kick + clamp(yards / 13, 1, 4), to: 'ret' });
      }
    }
    return { spot, legs };
  }

  const release = time('PASS_RELEASE');
  if (release !== undefined) {
    const target = openReceiver(play, release);
    if (target) {
      const from = hands(play, 'qb', release);
      let flight = 0.6;
      for (let i = 0; i < 4; i += 1) {
        const to = hands(play, target, release + flight);
        flight = clamp(Math.hypot(to[0] - from[0], to[2] - from[2]) / PASS_SPEED, 0.2, 2.5);
      }
      legs.push({ start: release, end: release + flight, to: target });
    }
    return { spot, legs };
  }

  // Run: hand off where a ball carrier passes closest to the quarterback, or pitch it when nobody does.
  let carrier = 'rb';
  let when = play.snapTime + 1.2;
  let closest = 1.7;
  for (let t = play.snapTime + 0.15; t <= play.snapTime + 1.4; t += 0.05) {
    const players = playersAt(play, t);
    const qb = players.get('qb');
    if (!qb) break;
    for (const id of ['rb', 'wr1', 'wr2', 'wr3']) {
      const p = players.get(id);
      const d = p ? Math.hypot(p.x - qb.x, p.z - qb.z) : Infinity;
      if (d < closest) {
        closest = d;
        carrier = id;
        when = t;
      }
    }
  }
  if (ids.has('qb') && ids.has(carrier)) {
    const from = hands(play, 'qb', when);
    const to = hands(play, carrier, when + 0.2);
    const gap = Math.hypot(to[0] - from[0], to[2] - from[2]);
    legs.push({ start: when, end: when + clamp(gap / 14, 0.12, 0.5), to: carrier });
  }
  return { spot, legs };
}

export interface PlayBall {
  position: Vec3;
  /** The ball is in flight (snap, pass, pitch or kick). */
  flying: boolean;
}

export function playBallAt(play: PlayDocument, time: number): PlayBall {
  let plan = cache.get(play);
  if (!plan) {
    plan = buildPlan(play);
    cache.set(play, plan);
  }
  const where = (to: Leg['to'], t: number): Vec3 => (typeof to === 'string' ? hands(play, to, t) : to);
  let from: Leg['to'] = plan.spot;
  for (const leg of plan.legs) {
    if (time < leg.start) break;
    if (time < leg.end) {
      const span = leg.end - leg.start;
      const k = (time - leg.start) / span;
      const a = where(from, leg.start);
      const b = where(leg.to, leg.end);
      // Straight line between the ends plus the gravity arc for this flight time.
      const arc = 0.5 * GRAVITY_YDS * span * span * k * (1 - k);
      return { position: [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + arc, lerp(a[2], b[2], k)], flying: true };
    }
    from = leg.to;
  }
  return { position: where(from, time), flying: false };
}
