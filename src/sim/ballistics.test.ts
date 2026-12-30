import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../types/play';
import { ballPositionAt, leadPassResidual, solveLeadPass, type LeadPassInput } from './ballistics';
import { fieldToMeters, velocityToMeters } from './units';

describe('solveLeadPass', () => {
  // Spec case: QB=(0,1.9,0) m, WR=(12 yd, 1.5 m, 10 yd), V_r=(-6.5 yd/s, 0, 5.5 yd/s), s=24 m/s.
  const specInput: LeadPassInput = {
    qbPos: [0, 1.9, 0],
    receiverPos: fieldToMeters(12, 10, 1.5),
    receiverVel: velocityToMeters(-6.5, 5.5),
    passSpeed: 24,
  };

  it('matches the reference case: t ~= 0.596 s with error under 0.001 m', () => {
    const solution = solveLeadPass(specInput);
    expect(solution).not.toBeNull();
    expect(solution!.flightTime).toBeCloseTo(0.596, 2);
    expect(Math.abs(solution!.flightTime - 0.596)).toBeLessThan(0.001);
    expect(Math.abs(solution!.residual)).toBeLessThan(0.001);
  });

  it('leads the receiver: the aim point is ahead of the receiver along his velocity', () => {
    const solution = solveLeadPass(specInput)!;
    const t = solution.flightTime;
    // Receiver runs toward -X and +Z, so the aim point must be left of and deeper than him.
    expect(solution.aimPoint[0]).toBeLessThan(specInput.receiverPos[0]);
    expect(solution.aimPoint[2]).toBeGreaterThan(specInput.receiverPos[2]);
    expect(solution.aimPoint[1]).toBeCloseTo(1.5, 9);
    // Aim point is exactly receiver position + velocity * t.
    expect(solution.aimPoint[0]).toBeCloseTo(specInput.receiverPos[0] + specInput.receiverVel[0] * t, 9);
    expect(solution.aimPoint[2]).toBeCloseTo(specInput.receiverPos[2] + specInput.receiverVel[2] * t, 9);
  });

  it('the launched ball arrives at the aim point at the solved flight time', () => {
    const solution = solveLeadPass(specInput)!;
    const ball = ballPositionAt(specInput.qbPos, solution.launchVelocity, solution.flightTime);
    for (let i = 0; i < 3; i += 1) {
      expect(ball[i]).toBeCloseTo(solution.aimPoint[i], 9);
    }
    // The signed miss distance at that time is zero.
    expect(Math.abs(leadPassResidual(solution.flightTime, specInput))).toBeLessThan(1e-6);
  });

  it('handles a stationary receiver: gravity makes hang time longer than distance / speed', () => {
    const input: LeadPassInput = {
      qbPos: [0, 1.9, 0],
      receiverPos: [0, 1.5, 20],
      receiverVel: [0, 0, 0],
      passSpeed: 20,
    };
    const solution = solveLeadPass(input)!;
    const straightLine = Math.hypot(0, 1.5 - 1.9, 20) / 20;
    expect(solution.flightTime).toBeGreaterThan(straightLine);
    // Gravity adds a 4.905 t^2 drop to the vertical distance: the real answer is ~1.028 s.
    expect(solution.flightTime).toBeCloseTo(1.028, 2);
    expect(Math.abs(leadPassResidual(solution.flightTime, input))).toBeLessThan(1e-6);
    expect(solution.aimPoint[2]).toBeCloseTo(20, 9);
    expect(solution.aimPoint[1]).toBeCloseTo(1.5, 9);
    expect(Math.hypot(...solution.launchVelocity)).toBeCloseTo(20, 6);

    // With zero gravity the pass is a straight line: flight time = distance / speed.
    const flat = solveLeadPass({ ...input, gravity: 0 })!;
    expect(flat.flightTime).toBeCloseTo(straightLine, 6);
  });

  it('solves the same problem in any horizontal direction (x-axis pass)', () => {
    const input: LeadPassInput = {
      qbPos: [0, 1.9, 0],
      receiverPos: [10, 1.4, 0],
      receiverVel: [0, 0, 6],
      passSpeed: 22,
    };
    const solution = solveLeadPass(input)!;
    expect(Math.abs(solution.residual)).toBeLessThan(1e-6);
    // Required launch speed equals the pass speed.
    const speed = Math.hypot(...solution.launchVelocity);
    expect(speed).toBeCloseTo(22, 6);
    expect(solution.aimPoint[2]).toBeGreaterThan(0);
  });

  it('returns null when no solution exists within the scan window', () => {
    // Receiver runs away faster than the ball can travel.
    const unreachable: LeadPassInput = {
      qbPos: [0, 1.9, 0],
      receiverPos: [0, 1.5, 5],
      receiverVel: [0, 0, 30],
      passSpeed: 20,
    };
    expect(solveLeadPass(unreachable)).toBeNull();

    // Extreme arm strength not enough over a tiny scan window.
    const tooSlow: LeadPassInput = {
      qbPos: [0, 1.9, 0],
      receiverPos: [0, 1.5, 80],
      receiverVel: [0, 0, 0],
      passSpeed: 10,
      maxFlightTime: 4,
    };
    expect(solveLeadPass(tooSlow)).toBeNull();
  });

  it('rejects a non-positive pass speed', () => {
    expect(() => solveLeadPass({ ...specInput, passSpeed: 0 })).toThrow(RangeError);
    expect(() => solveLeadPass({ ...specInput, passSpeed: -5 })).toThrow(RangeError);
  });

  it('respects a custom gravity value', () => {
    const input: LeadPassInput = {
      qbPos: [0, 1.9, 0],
      receiverPos: [0, 1.9, 15],
      receiverVel: [0, 0, 0],
      passSpeed: 15,
      gravity: 0,
    };
    const solution = solveLeadPass(input)!;
    expect(solution.flightTime).toBeCloseTo(1, 6);
    const launch: Vec3 = solution.launchVelocity;
    expect(launch[1]).toBeCloseTo(0, 9);
  });
});
