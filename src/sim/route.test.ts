import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRouteCurve, sampleRoute, yawFromTangent } from './route';
import { applyEasing, EASING_NAMES } from './easing';

function distance(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

describe('route geometry (arc-length sampling)', () => {
  it('moves equal distances for equal u steps even with uneven waypoint spacing', () => {
    const waypoints: [number, number][] = [
      [0, 2],
      [0, 4],
      [0, 30],
      [6, 34],
    ];
    const curve = createRouteCurve([0, 0], waypoints, true);
    expect(curve).not.toBeNull();

    const steps = 60;
    const stepLengths: number[] = [];
    let previous = curve!.getPointAt(0);
    for (let i = 1; i <= steps; i += 1) {
      const point = curve!.getPointAt(i / steps);
      stepLengths.push(distance(previous, point));
      previous = point;
    }

    const expected = curve!.getLength() / steps;
    for (const length of stepLengths) {
      // getPointAt (not getPoint) keeps spacing uniform within 1% on this route.
      expect(Math.abs(length - expected)).toBeLessThan(expected * 0.01);
    }
  });

  it('gives unit-length tangents and is not fooled by dense vs sparse waypoints', () => {
    const sparse = createRouteCurve([0, 0], [[0, 40]], true)!;
    const dense = createRouteCurve([0, 0], [[0, 10], [0, 20], [0, 30], [0, 40]], true)!;

    expect(sparse.getLength()).toBeCloseTo(40, 6);
    expect(dense.getLength()).toBeCloseTo(40, 6);

    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const a = sparse.getPointAt(u);
      const b = dense.getPointAt(u);
      expect(a.z).toBeCloseTo(b.z, 5);
      const tangent = dense.getTangentAt(u);
      expect(Math.hypot(tangent.x, tangent.z)).toBeCloseTo(1, 6);
    }
  });

  it('builds straight polylines when smooth is false', () => {
    const curve = createRouteCurve([0, 0], [[10, 0], [10, 10]], false)!;
    expect(curve.getLength()).toBeCloseTo(20, 6);
    const mid = curve.getPointAt(0.5);
    expect(mid.x).toBeCloseTo(10, 6);
    expect(mid.z).toBeCloseTo(0, 6);
    // First quarter of the arc length is on the first leg.
    const quarter = curve.getPointAt(0.25);
    expect(quarter.x).toBeCloseTo(5, 6);
    expect(quarter.z).toBeCloseTo(0, 6);
  });

  it('returns null when there are no waypoints', () => {
    expect(createRouteCurve([0, 0], [], true)).toBeNull();
  });

  it('re-samples after updateArcLengths when waypoints change in place', () => {
    const spline = createRouteCurve([0, 0], [[0, 10]], true) as THREE.CatmullRomCurve3;
    expect(spline.getPointAt(0.5).z).toBeCloseTo(5, 6);

    // Edit the control points in place, then refresh the arc-length table.
    spline.points[1].set(0, 0, 40);
    spline.updateArcLengths();
    const curve: THREE.Curve<THREE.Vector3> = spline;

    expect(curve.getLength()).toBeCloseTo(40, 6);
    expect(curve.getPointAt(0.5).z).toBeCloseTo(20, 6);
  });
});

describe('yaw helpers', () => {
  it('maps tangents to heading for a figure facing +Z', () => {
    expect(yawFromTangent(0, 1, 99)).toBeCloseTo(0, 9);
    expect(yawFromTangent(1, 0, 99)).toBeCloseTo(Math.PI / 2, 9);
    expect(yawFromTangent(0, -1, 99)).toBeCloseTo(Math.PI, 9);
    expect(yawFromTangent(0, 0, 1.25)).toBe(1.25);
  });

  it('sampleRoute returns the curve point and a finite heading', () => {
    const curve = createRouteCurve([0, 0], [[0, 10]], false)!;
    const sample = sampleRoute(curve, 0.3, 0);
    expect(sample.x).toBeCloseTo(0, 6);
    expect(sample.z).toBeCloseTo(3, 6);
    expect(sample.yaw).toBeCloseTo(0, 6);
  });
});

describe('easing', () => {
  it('starts at 0, ends at 1 and clamps out-of-range input', () => {
    for (const name of EASING_NAMES) {
      expect(applyEasing(name, 0)).toBeCloseTo(0, 9);
      expect(applyEasing(name, 1)).toBeCloseTo(1, 9);
      expect(applyEasing(name, -3)).toBe(0);
      expect(applyEasing(name, 4)).toBe(1);
    }
  });

  it('keeps all curves monotonic', () => {
    for (const name of EASING_NAMES) {
      let previous = -1;
      for (let i = 0; i <= 100; i += 1) {
        const value = applyEasing(name, i / 100);
        expect(value).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
    }
  });
});
