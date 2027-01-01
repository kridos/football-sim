import { clamp } from '../sim/units';
import type { MoveInput } from './gameSim';

/** The player you move yourself. */
export interface Steered {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/** Closest a player you move can get to another player. Below the interception distance, so tight coverage still matters. */
export const BODY_YDS = 0.55;
export const MOVE_BOUNDS = { maxAbsX: 26.2, minZ: -9.5, maxZ: 109 };

/** Move him with the held keys, relative to `yaw`, around the other players and inside `bounds`. */
export function steer(
  ctrl: Steered,
  move: MoveInput,
  yaw: number,
  speed: number,
  dt: number,
  others: readonly { x: number; z: number }[],
  bounds: { maxAbsX: number; minZ: number; maxZ: number } = MOVE_BOUNDS,
): void {
  const f = (move.forward ? 1 : 0) - (move.back ? 1 : 0);
  const r = (move.right ? 1 : 0) - (move.left ? 1 : 0);
  // forward = (sin yaw, cos yaw), right = (-cos yaw, sin yaw)
  const dx = f * Math.sin(yaw) - r * Math.cos(yaw);
  const dz = f * Math.cos(yaw) + r * Math.sin(yaw);
  const len = Math.hypot(dx, dz);
  ctrl.vx = len > 1e-6 ? (dx / len) * speed : 0;
  ctrl.vz = len > 1e-6 ? (dz / len) * speed : 0;
  ctrl.x += ctrl.vx * dt;
  ctrl.z += ctrl.vz * dt;
  for (const p of others) {
    const ox = ctrl.x - p.x;
    const oz = ctrl.z - p.z;
    const d = Math.hypot(ox, oz);
    if (d >= BODY_YDS || d < 1e-6) continue;
    ctrl.x = p.x + (ox / d) * BODY_YDS;
    ctrl.z = p.z + (oz / d) * BODY_YDS;
  }
  ctrl.x = clamp(ctrl.x, -bounds.maxAbsX, bounds.maxAbsX);
  ctrl.z = clamp(ctrl.z, bounds.minZ, bounds.maxZ);
}

const LUNGE = { seconds: 0.35, recover: 1, speed: 10, reach: 4 };

/** A dive at the ball carrier: quick and straight at him, then slow for a moment if it misses. */
export class Lunge {
  private at = -Infinity;

  start(time: number): void {
    if (time >= this.at + LUNGE.recover) this.at = time;
  }

  /** Sets his velocity and returns true while he dives. */
  drive(ctrl: Steered, him: { x: number; z: number } | undefined, time: number, dt: number): boolean {
    if (time > this.at + LUNGE.seconds || !him) return false;
    const dx = him.x - ctrl.x;
    const dz = him.z - ctrl.z;
    const gap = Math.hypot(dx, dz);
    if (gap > LUNGE.reach || gap < 1e-6) return false;
    ctrl.vx = (dx / gap) * LUNGE.speed;
    ctrl.vz = (dz / gap) * LUNGE.speed;
    const k = Math.min(1, (LUNGE.speed * dt) / gap);
    ctrl.x += dx * k;
    ctrl.z += dz * k;
    return true;
  }

  /** Share of his normal speed he has left. */
  pace(time: number): number {
    return time < this.at + LUNGE.recover ? 0.6 : 1;
  }
}
