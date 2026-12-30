import type { Vec3 } from '../types/play';
import { GRAVITY } from './units';

/**
 * Ballistic lead-pass solver (all values in meters and seconds).
 *
 * A ball leaves the QB at P_q with speed s. After t seconds it is at
 *   B(t) = P_q + v0 * t - 0.5 * g * t^2 * y_hat
 * The receiver is at R(t) = P_r + V_r * t. For the ball to meet the receiver:
 *   | R(t) - P_q + 0.5 * g * t^2 * y_hat | = s * t
 * We scan t in small steps for a sign change, then bisect to refine it.
 */

export interface LeadPassInput {
  /** QB release point in meters. */
  qbPos: Vec3;
  /** Receiver position at release time in meters. */
  receiverPos: Vec3;
  /** Receiver velocity in m/s. */
  receiverVel: Vec3;
  /** Pass speed at release in m/s. */
  passSpeed: number;
  gravity?: number;
  /** Upper bound for the flight-time scan in seconds (default 8). */
  maxFlightTime?: number;
  /** Scan step in seconds (default 0.01). */
  scanStep?: number;
}

export interface LeadPassSolution {
  /** Flight time in seconds. */
  flightTime: number;
  /** Where the receiver will be at catch time (meters). */
  aimPoint: Vec3;
  /** Initial ball velocity that makes the pass arrive on target (m/s). */
  launchVelocity: Vec3;
  /** Signed miss distance at the solution: |D(t)| - s*t, in meters. */
  residual: number;
}

/** Signed miss distance of the ballistic equation at flight time t (meters). */
export function leadPassResidual(t: number, input: LeadPassInput): number {
  const g = input.gravity ?? GRAVITY;
  const [qx, qy, qz] = input.qbPos;
  const [rx, ry, rz] = input.receiverPos;
  const [vx, vy, vz] = input.receiverVel;
  const dx = rx + vx * t - qx;
  const dy = ry + vy * t - qy + 0.5 * g * t * t;
  const dz = rz + vz * t - qz;
  return Math.hypot(dx, dy, dz) - input.passSpeed * t;
}

export function solveLeadPass(input: LeadPassInput): LeadPassSolution | null {
  const { passSpeed } = input;
  if (!(passSpeed > 0)) {
    throw new RangeError('passSpeed must be greater than 0');
  }

  const gravity = input.gravity ?? GRAVITY;
  const maxT = input.maxFlightTime ?? 8;
  const step = input.scanStep ?? 0.01;
  const f = (t: number) => leadPassResidual(t, input);

  // 1D scan for the first sign change from + to -.
  let a = 0;
  let fa = f(0);
  if (Math.abs(fa) < 1e-12) return null; // receiver is on top of the QB: nothing to lead
  let bracket: [number, number] | null = null;
  while (a < maxT) {
    const b = Math.min(a + step, maxT);
    const fb = f(b);
    if ((fa > 0 && fb <= 0) || (fa < 0 && fb >= 0)) {
      bracket = [a, b];
      break;
    }
    a = b;
    fa = fb;
  }
  if (!bracket) return null;

  // Bisection on the bracket.
  let lo = bracket[0];
  let hi = bracket[1];
  let flo = f(lo);
  for (let i = 0; i < 80 && hi - lo > 1e-12; i += 1) {
    const mid = (lo + hi) / 2;
    const fmid = f(mid);
    if ((flo > 0 && fmid > 0) || (flo < 0 && fmid < 0)) {
      lo = mid;
      flo = fmid;
    } else {
      hi = mid;
    }
  }
  const flightTime = (lo + hi) / 2;
  if (!(flightTime > 1e-9)) return null;

  const [qx, qy, qz] = input.qbPos;
  const [rx, ry, rz] = input.receiverPos;
  const [vx, vy, vz] = input.receiverVel;

  const aimPoint: Vec3 = [rx + vx * flightTime, ry + vy * flightTime, rz + vz * flightTime];
  const launchVelocity: Vec3 = [
    (aimPoint[0] - qx) / flightTime,
    (aimPoint[1] - qy) / flightTime + 0.5 * gravity * flightTime,
    (aimPoint[2] - qz) / flightTime,
  ];

  return {
    flightTime,
    aimPoint,
    launchVelocity,
    residual: f(flightTime),
  };
}

/** Ball position at time t after release (meters). */
export function ballPositionAt(origin: Vec3, launchVelocity: Vec3, t: number, gravity = GRAVITY): Vec3 {
  return [
    origin[0] + launchVelocity[0] * t,
    origin[1] + launchVelocity[1] * t - 0.5 * gravity * t * t,
    origin[2] + launchVelocity[2] * t,
  ];
}
