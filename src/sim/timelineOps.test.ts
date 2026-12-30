import { describe, expect, it } from 'vitest';
import { SAMPLE_PLAY } from '../data/samplePlay';
import { evaluatePlayAtTime } from './evaluate';
import {
  computeEditedTimes,
  MIN_SEGMENT_SECONDS,
  snapToStep,
  updateSegmentTimesInPlay,
} from './timelineOps';

const DURATION = 6;

describe('snapToStep', () => {
  it('rounds to the nearest 0.1 s step', () => {
    expect(snapToStep(2.04)).toBe(2);
    expect(snapToStep(2.06)).toBe(2.1);
    expect(snapToStep(3.45, 0.05)).toBe(3.45);
  });
});

describe('computeEditedTimes', () => {
  it('moves a segment, keeps its length, and snaps the start', () => {
    expect(computeEditedTimes(2.0, 3.5, 'move', 0.33, DURATION, true)).toEqual({
      startTime: 2.3,
      endTime: 3.8,
    });
  });

  it('moves without snapping when snap is off', () => {
    expect(computeEditedTimes(2.0, 3.5, 'move', 0.33, DURATION, false)).toEqual({
      startTime: 2.33,
      endTime: 3.83,
    });
  });

  it('clamps a moved segment inside the play', () => {
    expect(computeEditedTimes(2.0, 3.5, 'move', -10, DURATION, true)).toEqual({
      startTime: 0,
      endTime: 1.5,
    });
    expect(computeEditedTimes(2.0, 3.5, 'move', 10, DURATION, true)).toEqual({
      startTime: 4.5,
      endTime: 6,
    });
  });

  it('resizes the start edge and keeps a minimum length', () => {
    expect(computeEditedTimes(2.0, 3.5, 'resize-start', 0.5, DURATION, true)).toEqual({
      startTime: 2.5,
      endTime: 3.5,
    });
    const shrunk = computeEditedTimes(2.0, 3.5, 'resize-start', 10, DURATION, true);
    expect(shrunk.endTime - shrunk.startTime).toBeCloseTo(MIN_SEGMENT_SECONDS, 6);
    expect(computeEditedTimes(2.0, 3.5, 'resize-start', -10, DURATION, true)).toEqual({
      startTime: 0,
      endTime: 3.5,
    });
  });

  it('resizes the end edge within the play', () => {
    expect(computeEditedTimes(2.0, 3.5, 'resize-end', 0.4, DURATION, true)).toEqual({
      startTime: 2.0,
      endTime: 3.9,
    });
    expect(computeEditedTimes(2.0, 3.5, 'resize-end', 10, DURATION, true)).toEqual({
      startTime: 2.0,
      endTime: 6,
    });
    const shrunk = computeEditedTimes(2.0, 3.5, 'resize-end', -10, DURATION, true);
    expect(shrunk.endTime - shrunk.startTime).toBeCloseTo(MIN_SEGMENT_SECONDS, 6);
  });
});

describe('updateSegmentTimesInPlay', () => {
  const qb = SAMPLE_PLAY.offense.find((track) => track.id === 'qb')!;
  const dropback = qb.segments[0];

  it('returns a new document and leaves the original unchanged', () => {
    const next = updateSegmentTimesInPlay(SAMPLE_PLAY, 'qb', dropback.id, {
      startTime: 1.5,
      endTime: 3.0,
    });
    expect(next).not.toBe(SAMPLE_PLAY);
    expect(next.offense).not.toBe(SAMPLE_PLAY.offense);
    const nextSegment = next.offense.find((track) => track.id === 'qb')!.segments[0];
    expect(nextSegment.startTime).toBe(1.5);
    expect(nextSegment.endTime).toBe(3.0);
    expect(nextSegment.waypoints).toBe(dropback.waypoints);
    // Original is untouched, and other tracks keep their identity.
    expect(dropback.startTime).toBe(2.0);
    expect(dropback.endTime).toBe(3.5);
    expect(next.defense).toBe(SAMPLE_PLAY.defense);
    expect(next.offense[1]).toBe(SAMPLE_PLAY.offense[1]);
  });

  it('returns the same document when nothing changes', () => {
    const same = updateSegmentTimesInPlay(SAMPLE_PLAY, 'qb', dropback.id, {
      startTime: dropback.startTime,
      endTime: dropback.endTime,
    });
    expect(same).toBe(SAMPLE_PLAY);
    const missing = updateSegmentTimesInPlay(SAMPLE_PLAY, 'nope', dropback.id, {
      startTime: 1,
      endTime: 2,
    });
    expect(missing).toBe(SAMPLE_PLAY);
  });

  it('the 3D evaluator follows the edited times', () => {
    const before = evaluatePlayAtTime(SAMPLE_PLAY, 3.0).players.find((player) => player.id === 'qb')!;
    expect(before.z).toBeGreaterThan(-8.45);
    expect(before.segmentId).toBe(dropback.id);

    const edited = updateSegmentTimesInPlay(SAMPLE_PLAY, 'qb', dropback.id, {
      startTime: 1.5,
      endTime: 3.0,
    });
    const after = evaluatePlayAtTime(edited, 3.0).players.find((player) => player.id === 'qb')!;
    expect(after.z).toBeCloseTo(-8.5, 2);
  });
});
