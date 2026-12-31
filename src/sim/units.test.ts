import { describe, expect, it } from 'vitest';
import {
  FIELD,
  GRAVITY,
  METERS_TO_YARDS,
  YARDS_TO_METERS,
  clamp,
  fieldToMeters,
  lerp,
  mToYd,
  velocityToMeters,
  ydToM,
} from './units';

describe('units', () => {
  it('uses the exact yard to meter factor', () => {
    expect(YARDS_TO_METERS).toBe(0.9144);
    expect(ydToM(100)).toBeCloseTo(91.44, 10);
    expect(mToYd(91.44)).toBeCloseTo(100, 10);
    expect(METERS_TO_YARDS).toBeCloseTo(1 / 0.9144, 12);
  });

  it('round-trips values between yards and meters', () => {
    for (const value of [-26.67, -3, 0, 0.5, 12, 53.33]) {
      expect(mToYd(ydToM(value))).toBeCloseTo(value, 12);
    }
  });

  it('defines a regulation field', () => {
    expect(FIELD.halfWidthYds).toBeCloseTo(26.6667, 3);
    expect(FIELD.offenseEndZoneBackZ).toBe(-10);
    expect(FIELD.defenseEndZoneBackZ).toBe(110);
    expect(FIELD.hashFromCenterYds).toBeCloseTo(20 / 3, 9);
    expect(GRAVITY).toBe(9.81);
  });

  it('converts field positions and velocities to physics meters', () => {
    const p = fieldToMeters(12, 10, 1.9);
    expect(p[0]).toBeCloseTo(10.9728, 6);
    expect(p[1]).toBe(1.9);
    expect(p[2]).toBeCloseTo(9.144, 6);

    const v = velocityToMeters(-6.5, 5.5);
    expect(v[0]).toBeCloseTo(-5.9436, 6);
    expect(v[1]).toBe(0);
    expect(v[2]).toBeCloseTo(5.0292, 6);
  });

  it('clamps and lerps', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});
