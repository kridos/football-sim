import type { PlayDocument } from '../types/play';
import { evaluatePlayAtTime, type PlayFrame, type PlayerFrame } from './evaluate';
import { lerp } from './units';

/**
 * Body contact between blockers and defenders.
 *
 * Routes are scripted, so a rusher's route runs straight through his blocker.
 * This layer replays the play once at a fixed step, lets blockers and defenders
 * push each other, and stores how far each player ends up from his scripted
 * route. The result is cached per play document and only depends on the
 * time, so scrubbing the timeline backwards gives the same picture.
 */

const DT = 1 / 30;
/** Closest a blocker and a defender get, center to center, in yards. */
export const BLOCK_DISTANCE = 0.95;
const QB_DISTANCE = 0.8;
/** Players this close to the contact distance count as engaged. */
const ENGAGE_SLACK = 0.12;
/** How fast an engaged player can still work toward his route (yards per second). */
const RUSH_SPEED = 1.6;
const ANCHOR_SPEED = 3;
const RECOVER_SPEED = 8;
/** A free pass blocker slides over to a rusher this close (yards), at this speed (yards per second). */
const SLIDE_REACH = 4;
const SLIDE_SPEED = 6.5;
/** How far ahead a pass blocker reads the rush: one second. */
const INTERCEPT_STEPS = 30;
/** Share of each push taken by the blocker. The rest moves the defender. */
const BLOCKER_GIVE = 0.35;
/** Pass blockers give ground so the pocket slowly closes. */
const PASS_BLOCKER_GIVE = 0.7;

export interface ContactPlayerFrame extends PlayerFrame {
  /** The opponent this player is locked up with, if any. */
  engagedWith: string | null;
  /** Moving backward while facing the play. */
  backpedal: boolean;
}

/** Defenders in zone turn and run above this speed (yards per second). */
const BACKPEDAL_MAX = 6.5;

/** Pass blockers, the quarterback and zone defenders retreat without turning their backs. */
function backpedals(p: PlayerFrame): boolean {
  const downfield = Math.cos(p.yaw);
  if (p.segmentType === 'block' || p.segmentType === 'dropback') return downfield < -0.3;
  return p.segmentType === 'zone' && p.side === 'defense' && p.speedYds < BACKPEDAL_MAX && downfield > 0.3;
}

interface Offsets {
  x: number[];
  z: number[];
  foe: (string | null)[];
}

interface Body {
  x: number;
  z: number;
  foe: string | null;
  /** On his scripted route, not displaced by contact. */
  free: boolean;
}

const cache = new WeakMap<PlayDocument, Map<string, Offsets>>();

function build(play: PlayDocument): Map<string, Offsets> {
  const bodies = new Map<string, Body>();
  const out = new Map<string, Offsets>();
  for (const p of evaluatePlayAtTime(play, 0).players) {
    bodies.set(p.id, { x: p.x, z: p.z, foe: null, free: true });
    out.set(p.id, { x: [], z: [], foe: [] });
  }

  // Run and screen blockers have scripted targets, so only pass blockers slide.
  const passBlocking = play.category !== 'run' && play.category !== 'screen' && play.category !== 'rpo';
  const steps = Math.ceil(play.duration / DT) + 1;
  const give = passBlocking ? PASS_BLOCKER_GIVE : BLOCKER_GIVE;
  const frames = Array.from({ length: steps + 1 }, (_, i) => evaluatePlayAtTime(play, i * DT).players);
  for (let i = 0; i <= steps; i += 1) {
    const t = i * DT;
    const players = frames[i];

    const slides = passBlocking && t >= play.snapTime ? pickRushers(frames, i, bodies) : null;

    for (const p of players) {
      const body = bodies.get(p.id)!;
      const slide = slides?.get(p.id);
      if (slide) {
        const gap = Math.hypot(slide.x - body.x, slide.z - body.z);
        const k = Math.min(1, (SLIDE_SPEED * DT) / Math.max(gap, 1e-6));
        body.x += (slide.x - body.x) * k;
        body.z += (slide.z - body.z) * k;
        body.free = false;
        body.foe = null;
        continue;
      }
      const dx = p.x - body.x;
      const dz = p.z - body.z;
      const gap = Math.hypot(dx, dz);
      let reach = Infinity;
      if (body.foe) reach = (p.side === 'offense' ? ANCHOR_SPEED : RUSH_SPEED) * DT;
      else if (!body.free) reach = Math.max(RECOVER_SPEED, p.speedYds * 1.25) * DT;
      const k = gap <= reach ? 1 : reach / gap;
      body.x += dx * k;
      body.z += dz * k;
      body.free = k === 1;
      body.foe = null;
    }

    if (t >= play.snapTime) {
      const blockers = players.filter((p) => p.side === 'offense' && p.segmentType === 'block');
      const defenders = players.filter((p) => p.side === 'defense');
      const qb = bodies.get('qb');
      for (let pass = 0; pass < 3; pass += 1) {
        for (const b of blockers) {
          for (const d of defenders) push(bodies.get(b.id)!, bodies.get(d.id)!, BLOCK_DISTANCE, give);
        }
        if (qb) for (const d of defenders) push(qb, bodies.get(d.id)!, QB_DISTANCE, 0);
      }
      for (const b of blockers) {
        const bb = bodies.get(b.id)!;
        let nearest = BLOCK_DISTANCE + ENGAGE_SLACK;
        for (const d of defenders) {
          const db = bodies.get(d.id)!;
          const dist = Math.hypot(db.x - bb.x, db.z - bb.z);
          if (dist > BLOCK_DISTANCE + ENGAGE_SLACK) continue;
          db.foe = b.id;
          if (dist <= nearest) {
            nearest = dist;
            bb.foe = d.id;
          }
        }
      }
    }

    for (const p of players) {
      const body = bodies.get(p.id)!;
      const track = out.get(p.id)!;
      track.x.push(body.x - p.x);
      track.z.push(body.z - p.z);
      track.foe.push(body.foe);
    }
  }
  return out;
}

/**
 * Give each free pass blocker the nearest unblocked rusher, and the first spot where he can
 * cut him off from the quarterback. Blockers already in contact (last step) stay in front of their man.
 */
function pickRushers(frames: PlayerFrame[][], i: number, bodies: Map<string, Body>): Map<string, { x: number; z: number }> {
  const players = frames[i];
  const out = new Map<string, { x: number; z: number }>();
  const qb = bodies.get('qb');
  if (!qb) return out;
  const between = (x: number, z: number) => {
    const gap = Math.max(Math.hypot(qb.x - x, qb.z - z), 1e-6);
    return { x: x + ((qb.x - x) / gap) * BLOCK_DISTANCE, z: z + ((qb.z - z) / gap) * BLOCK_DISTANCE };
  };
  const linemen = players.filter((p) => p.side === 'offense' && p.segmentType === 'block');
  for (const p of linemen) {
    const foe = bodies.get(p.id)!.foe;
    if (foe) out.set(p.id, between(bodies.get(foe)!.x, bodies.get(foe)!.z));
  }
  const blockers = linemen.filter((p) => !out.has(p.id));
  const pairs = players
    .filter((d) => d.side === 'defense' && !bodies.get(d.id)!.foe && bodies.get(d.id)!.z < 1.5)
    .flatMap((d) => {
      const db = bodies.get(d.id)!;
      return blockers.map((b) => {
        const bb = bodies.get(b.id)!;
        return { b: b.id, d: d.id, bb, db, dist: Math.hypot(db.x - bb.x, db.z - bb.z) };
      });
    })
    .filter((pair) => pair.dist < SLIDE_REACH)
    .sort((a, b) => a.dist - b.dist);
  const taken = new Set<string>();
  for (const { b, d, bb, db } of pairs) {
    if (out.has(b) || taken.has(d)) continue;
    taken.add(d);
    const at = players.findIndex((p) => p.id === d);
    for (let step = 0; step <= INTERCEPT_STEPS; step += 1) {
      const later = frames[Math.min(frames.length - 1, i + step)][at];
      const spot = between(db.x + later.x - players[at].x, db.z + later.z - players[at].z);
      out.set(b, spot);
      if (Math.hypot(spot.x - bb.x, spot.z - bb.z) <= SLIDE_SPEED * DT * step) break;
    }
  }
  return out;
}

/** Push two bodies apart until they are `min` yards from each other. `give` is the share body a takes. */
function push(a: Body, b: Body, min: number, give: number): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d >= min) return;
  // Exactly on top of each other: separate along the field.
  const nx = d > 1e-6 ? dx / d : 0;
  const nz = d > 1e-6 ? dz / d : 1;
  const overlap = min - d;
  a.x -= nx * overlap * give;
  a.z -= nz * overlap * give;
  b.x += nx * overlap * (1 - give);
  b.z += nz * overlap * (1 - give);
  if (give > 0) a.free = false;
  b.free = false;
}

/** evaluatePlayAtTime plus blocking contact. Players who touch nobody are exactly on their routes. */
export function evaluateWithContact(
  play: PlayDocument,
  time: number,
): Omit<PlayFrame, 'players'> & { players: ContactPlayerFrame[] } {
  let offsets = cache.get(play);
  if (!offsets) {
    offsets = build(play);
    cache.set(play, offsets);
  }
  const frame = evaluatePlayAtTime(play, time);
  const last = Math.ceil(play.duration / DT) + 1;
  const at = Math.min(last, Math.max(0, frame.time / DT));
  const i = Math.floor(at);
  const j = Math.min(last, i + 1);
  const k = at - i;

  const players: ContactPlayerFrame[] = frame.players.map((p) => {
    const o = offsets.get(p.id)!;
    const backpedal = backpedals(p);
    return {
      ...p,
      yaw: backpedal ? Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)) : p.yaw,
      backpedal,
      x: p.x + lerp(o.x[i], o.x[j], k),
      z: p.z + lerp(o.z[i], o.z[j], k),
      engagedWith: o.foe[i],
    };
  });
  const byId = new Map(players.map((p) => [p.id, p]));
  for (const p of players) {
    const foe = p.engagedWith ? byId.get(p.engagedWith) : undefined;
    if (!foe) continue;
    p.yaw = Math.atan2(foe.x - p.x, foe.z - p.z);
    p.speedYds = Math.min(p.speedYds, RUSH_SPEED);
    p.backpedal = false;
  }
  return { ...frame, players };
}
