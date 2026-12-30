import { describe, expect, it } from 'vitest';
import { SAMPLE_PLAY } from '../data/samplePlay';
import { FIELD } from './units';
import {
  ROUTE_BOUNDS,
  clampFieldPoint,
  duplicatePlay,
  flipPlayHorizontal,
  updateWaypointInPlay,
} from './routeOps';

describe('clampFieldPoint', () => {
  it('keeps points inside the bounds and rounds to 0.01 yards', () => {
    expect(clampFieldPoint([10.123, 20.456])).toEqual([10.12, 20.46]);
    expect(clampFieldPoint([500, 20])).toEqual([ROUTE_BOUNDS.maxAbsX, 20]);
    expect(clampFieldPoint([-500, 20])).toEqual([-ROUTE_BOUNDS.maxAbsX, 20]);
    expect(clampFieldPoint([0, 500])).toEqual([0, FIELD.defenseEndZoneBackZ - 0.5]);
    expect(clampFieldPoint([0, -500])).toEqual([0, FIELD.offenseEndZoneBackZ + 0.5]);
    expect(clampFieldPoint([Number.NaN, Number.POSITIVE_INFINITY])).toEqual([0, 0]);
  });
});

describe('updateWaypointInPlay', () => {
  it('moves only the chosen waypoint and returns a new document', () => {
    const next = updateWaypointInPlay(SAMPLE_PLAY, 'wr3', 'wr3-s2', 0, [12.345, 6.789]);
    expect(next).not.toBe(SAMPLE_PLAY);
    expect(next.offense).not.toBe(SAMPLE_PLAY.offense);
    expect(next.defense).toBe(SAMPLE_PLAY.defense);

    const track = next.offense.find((t) => t.id === 'wr3')!;
    const segment = track.segments.find((s) => s.id === 'wr3-s2')!;
    expect(segment.waypoints[0]).toEqual([12.35, 6.79]);
    expect(segment.waypoints).toHaveLength(1);
    expect(segment.startTime).toBe(2.0);
    expect(segment.endTime).toBe(2.8);

    // The original document is untouched (immutability).
    const original = SAMPLE_PLAY.offense.find((t) => t.id === 'wr3')!.segments.find((s) => s.id === 'wr3-s2')!;
    expect(original.waypoints[0]).toEqual([10.8, 5.6]);

    // Other players keep the same object references.
    expect(next.offense.find((t) => t.id === 'wr1')).toBe(SAMPLE_PLAY.offense.find((t) => t.id === 'wr1'));
  });

  it('edits a defender and a multi-waypoint segment without touching the other waypoints', () => {
    const next = updateWaypointInPlay(SAMPLE_PLAY, 'te', 'te-s1', 2, [7.5, 15.5]);
    const segment = next.defense === SAMPLE_PLAY.defense
      ? next.offense.find((t) => t.id === 'te')!.segments[0]
      : null;
    expect(next.defense).toBe(SAMPLE_PLAY.defense);
    expect(segment!.waypoints).toEqual([[6.0, 6.0], [6.1, 11.0], [7.5, 15.5]]);

    const defenseEdit = updateWaypointInPlay(SAMPLE_PLAY, 'fs', 'fs-s1', 1, [10.5, 22.0]);
    expect(defenseEdit.offense).toBe(SAMPLE_PLAY.offense);
    expect(defenseEdit.defense.find((t) => t.id === 'fs')!.segments[0].waypoints[1]).toEqual([10.5, 22.0]);
  });

  it('clamps the new point to the field', () => {
    const next = updateWaypointInPlay(SAMPLE_PLAY, 'wr1', 'wr1-s1', 0, [999, -999]);
    const wp = next.offense.find((t) => t.id === 'wr1')!.segments[0].waypoints[0];
    expect(wp).toEqual([ROUTE_BOUNDS.maxAbsX, ROUTE_BOUNDS.minZ]);
  });

  it('returns the same document when nothing changes or the target is unknown', () => {
    expect(updateWaypointInPlay(SAMPLE_PLAY, 'wr1', 'wr1-s1', 0, [20.3, 6.8])).toBe(SAMPLE_PLAY);
    expect(updateWaypointInPlay(SAMPLE_PLAY, 'nobody', 'wr1-s1', 0, [0, 0])).toBe(SAMPLE_PLAY);
    expect(updateWaypointInPlay(SAMPLE_PLAY, 'wr1', 'missing', 0, [0, 0])).toBe(SAMPLE_PLAY);
    expect(updateWaypointInPlay(SAMPLE_PLAY, 'wr1', 'wr1-s1', 9, [0, 0])).toBe(SAMPLE_PLAY);
    expect(updateWaypointInPlay(SAMPLE_PLAY, 'wr1', 'wr1-s1', -1, [0, 0])).toBe(SAMPLE_PLAY);
    expect(updateWaypointInPlay(SAMPLE_PLAY, 'wr1', 'wr1-s1', 0.5, [0, 0])).toBe(SAMPLE_PLAY);
  });
});

describe('flipPlayHorizontal', () => {
  it('mirrors every start position and waypoint across the middle of the field', () => {
    const flipped = flipPlayHorizontal(SAMPLE_PLAY);
    const wr1 = flipped.offense.find((t) => t.id === 'wr1')!;
    expect(wr1.startPos).toEqual([-20, -0.8]);
    expect(wr1.segments[0].waypoints).toEqual([[-20.3, 6.8]]);

    const wr3 = flipped.offense.find((t) => t.id === 'wr3')!;
    expect(wr3.segments[0].waypoints).toEqual([[6, -1.8], [-0.5, -1.9], [-6.2, -1.6], [-10.2, -0.8]]);

    const cb1 = flipped.defense.find((t) => t.id === 'cb1')!;
    expect(cb1.startPos).toEqual([-20.6, 7.6]);

    // The center stays on the center and nothing moves in z.
    expect(flipped.offense.find((t) => t.id === 'qb')!.startPos).toEqual([0, -2.5]);
    expect(flipped.offense.every((t) => t.segments.every((s) => s.waypoints.every((w) => Number.isFinite(w[0]))))).toBe(true);
  });

  it('is its own inverse and leaves the original document alone', () => {
    const once = flipPlayHorizontal(SAMPLE_PLAY);
    const twice = flipPlayHorizontal(once);
    expect(twice).toEqual(SAMPLE_PLAY);
    expect(SAMPLE_PLAY.offense.find((t) => t.id === 'wr1')!.startPos).toEqual([20, -0.8]);
    expect(once.offense).not.toBe(SAMPLE_PLAY.offense);
  });
});

describe('duplicatePlay', () => {
  it('makes an independent copy with a new id and a " (copy)" name', () => {
    const copy = duplicatePlay(SAMPLE_PLAY, 'play-test');
    expect(copy.id).toBe('play-test');
    expect(copy.name).toBe(`${SAMPLE_PLAY.name} (copy)`);
    expect(copy.offense).toEqual(SAMPLE_PLAY.offense);
    expect(copy.defense).toEqual(SAMPLE_PLAY.defense);
    expect(copy.events).toEqual(SAMPLE_PLAY.events);
    expect(copy.coverageTag).toBe(SAMPLE_PLAY.coverageTag);
    expect(copy.offense).not.toBe(SAMPLE_PLAY.offense);
    expect(copy.offense[0]).not.toBe(SAMPLE_PLAY.offense[0]);
    expect(copy.offense[0].segments[0]).not.toBe(SAMPLE_PLAY.offense[0].segments[0]);
    expect(copy.offense[0].segments[0].waypoints).not.toBe(SAMPLE_PLAY.offense[0].segments[0].waypoints);
  });

  it('uses a fresh id by default', () => {
    const a = duplicatePlay(SAMPLE_PLAY);
    const b = duplicatePlay(SAMPLE_PLAY);
    expect(a.id).not.toBe(SAMPLE_PLAY.id);
    expect(a.id).toMatch(/^play-/);
    expect(a.id).not.toBe(b.id);
  });
});
