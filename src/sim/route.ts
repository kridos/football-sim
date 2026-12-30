import * as THREE from 'three';
import type { Vec2 } from '../types/play';
import { clamp } from './units';

/**
 * Route geometry helpers.
 *
 * Routes are built with THREE.CatmullRomCurve3 (smooth) or a polyline of
 * THREE.LineCurve3 (sharp cuts). Positions and facing are ALWAYS read with
 * getPointAt(u) / getTangentAt(u), never getPoint(t): those use the cached
 * arc-length table, so a player moves at a constant speed along the route no
 * matter how unevenly spaced the waypoints are.
 *
 * The arc-length table is rebuilt (updateArcLengths) every time the curve is
 * created. Callers that edit waypoints in place must call curve.updateArcLengths()
 * themselves; the play evaluator always builds fresh curves for a new document.
 */

/** Number of arc-length samples for smooth routes. Higher = more uniform speed on tight curves. */
export const ARC_LENGTH_DIVISIONS = 600;

export function createRouteCurve(
  from: Vec2,
  waypoints: Vec2[],
  smooth: boolean,
): THREE.Curve<THREE.Vector3> | null {
  if (waypoints.length === 0) return null;

  const points = [
    new THREE.Vector3(from[0], 0, from[1]),
    ...waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  ];

  let curve: THREE.Curve<THREE.Vector3>;
  if (smooth) {
    const spline = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    spline.arcLengthDivisions = ARC_LENGTH_DIVISIONS;
    spline.updateArcLengths();
    curve = spline;
  } else {
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < points.length - 1; i += 1) {
      path.add(new THREE.LineCurve3(points[i], points[i + 1]));
    }
    path.updateArcLengths();
    curve = path;
  }
  return curve;
}

/** Heading (rotation.y) for a figure that faces local +Z. */
export function yawFromTangent(tx: number, tz: number, fallbackYaw: number): number {
  if (tx * tx + tz * tz < 1e-12) return fallbackYaw;
  return Math.atan2(tx, tz);
}

/** Sample position and yaw at normalized arc length u in [0, 1]. */
export function sampleRoute(
  curve: THREE.Curve<THREE.Vector3>,
  u: number,
  fallbackYaw: number,
): { x: number; z: number; yaw: number } {
  const uu = clamp(u, 0, 1);
  const point = curve.getPointAt(uu);
  const tangent = curve.getTangentAt(uu);
  return { x: point.x, z: point.z, yaw: yawFromTangent(tangent.x, tangent.z, fallbackYaw) };
}
