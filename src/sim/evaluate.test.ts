import { describe, expect, it } from 'vitest';
import {
  PLAY_SCHEMA_VERSION,
  type MoveSegment,
  type PlayDocument,
  type PlayerTrack,
} from '../types/play';
import { SAMPLE_PLAY } from '../data/samplePlay';
import { evaluatePlayAtTime } from './evaluate';
import { createRouteCurve } from './route';

function makePlay(offense: PlayerTrack[], defense: PlayerTrack[] = [], extra: Partial<PlayDocument> = {}): PlayDocument {
  return {
    schemaVersion: PLAY_SCHEMA_VERSION,
    id: 'test-play',
    name: 'Test Play',
    category: 'pass',
    snapTime: 2,
    duration: 6,
    offense,
    defense,
    events: [{ id: 'snap', time: 2, type: 'SNAP' }],
    coverageTag: 'Custom',
    ...extra,
  };
}

function seg(partial: Partial<MoveSegment> & Pick<MoveSegment, 'waypoints'>): MoveSegment {
  return {
    id: 'seg',
    type: 'stem',
    startTime: 1,
    endTime: 2,
    easing: 'linear',
    smooth: false,
    ...partial,
  };
}

function makeTrack(segments: MoveSegment[], startPos: [number, number] = [0, 0], side: 'offense' | 'defense' = 'offense'): PlayerTrack {
  return { id: 'p1', label: 'WR1', side, color: '#f1f5f9', startPos, segments };
}

describe('evaluatePlayAtTime', () => {
  it('holds the start position before the first segment and faces downfield', () => {
    const play = makePlay([makeTrack([seg({ startTime: 1, endTime: 2, waypoints: [[0, 10]] })], [3, -5])]);
    const frame = evaluatePlayAtTime(play, 0.5);
    const p = frame.players[0];
    expect(p.x).toBe(3);
    expect(p.z).toBe(-5);
    expect(p.yaw).toBe(0);
    expect(p.speedYds).toBe(0);
    expect(p.segmentId).toBeNull();
    expect(frame.phase).toBe('pre-snap');
  });

  it('gives defenders a base heading toward the line of scrimmage', () => {
    const play = makePlay([], [makeTrack([], [0, 8], 'defense')]);
    const p = evaluatePlayAtTime(play, 0).players[0];
    expect(p.yaw).toBeCloseTo(Math.PI, 9);
  });

  it('moves along a straight segment at constant speed, then holds at the end', () => {
    const play = makePlay([makeTrack([seg({ startTime: 1, endTime: 2, waypoints: [[0, 10]] })])]);

    expect(evaluatePlayAtTime(play, 1.25).players[0].z).toBeCloseTo(2.5, 9);
    expect(evaluatePlayAtTime(play, 1.5).players[0].z).toBeCloseTo(5, 9);
    expect(evaluatePlayAtTime(play, 1.5).players[0].speedYds).toBeCloseTo(10, 6);

    const after = evaluatePlayAtTime(play, 3).players[0];
    expect(after.z).toBeCloseTo(10, 9);
    expect(after.speedYds).toBe(0);
    expect(after.progress).toBe(1);
    expect(after.segmentId).toBe('seg');
  });

  it('agrees with getPointAt on smooth routes (arc-length parameterized)', () => {
    const waypoints: [number, number][] = [[4, 3], [6, 10], [1, 16]];
    const play = makePlay([makeTrack([seg({ startTime: 1, endTime: 3, waypoints, smooth: true })], [0, 0])]);
    const curve = createRouteCurve([0, 0], waypoints, true)!;
    const length = curve.getLength();

    for (const progress of [0, 0.1, 0.37, 0.5, 0.82, 1]) {
      const player = evaluatePlayAtTime(play, 1 + progress * 2).players[0];
      const expected = curve.getPointAt(progress);
      expect(player.x).toBeCloseTo(expected.x, 9);
      expect(player.z).toBeCloseTo(expected.z, 9);
      // Constant speed along the arc: length / duration while the segment is active.
      if (progress < 1) expect(player.speedYds).toBeCloseTo(length / 2, 6);
    }
  });

  it('keeps player speed uniform even when waypoints are unevenly spaced', () => {
    const waypoints: [number, number][] = [[0, 1], [0, 2], [0, 40]];
    const play = makePlay([makeTrack([seg({ startTime: 0, endTime: 4, waypoints, smooth: true })])]);
    const curve = createRouteCurve([0, 0], waypoints, true)!;

    let previous = evaluatePlayAtTime(play, 0).players[0];
    for (let i = 1; i <= 8; i += 1) {
      const current = evaluatePlayAtTime(play, i * 0.5).players[0];
      const distance = Math.hypot(current.x - previous.x, current.z - previous.z);
      expect(Math.abs(distance - curve.getLength() / 8)).toBeLessThan(0.05);
      previous = current;
    }
  });

  it('sets facing (yaw) from the route tangent', () => {
    const play = makePlay([
      makeTrack([seg({ startTime: 0, endTime: 1, waypoints: [[10, 0]] })], [0, 0]),
      { ...makeTrack([seg({ startTime: 0, endTime: 1, waypoints: [[0, 0], [0, -10]] })], [5, 5]), id: 'p2' },
    ]);
    const frame = evaluatePlayAtTime(play, 0.5);
    expect(frame.players[0].yaw).toBeCloseTo(Math.PI / 2, 3);
    expect(frame.players[1].yaw).toBeCloseTo(Math.PI, 3);
  });

  it('supports pre-snap motion before SNAP and fires events when their time passes', () => {
    const play = makePlay(
      [
        makeTrack([
          seg({ id: 'motion', type: 'motion', startTime: 0.4, endTime: 1.8, waypoints: [[0, -12]] }),
          seg({ id: 'route', type: 'stem', startTime: 2, endTime: 4, waypoints: [[0, 10]] }),
        ]),
      ],
      [],
      {
        events: [
          { id: 'e1', time: 2, type: 'SNAP' },
          { id: 'e2', time: 3.5, type: 'DROP_PLANT' },
          { id: 'e3', time: 4, type: 'PASS_RELEASE' },
        ],
      },
    );

    // Motion runs 0.4 -> 1.8 s: at 1.1 s the player is halfway to z = -12.
    const pre = evaluatePlayAtTime(play, 1.1);
    expect(pre.phase).toBe('pre-snap');
    expect(pre.players[0].z).toBeCloseTo(-6, 6);
    expect(pre.players[0].segmentType).toBe('motion');
    expect(pre.firedEvents.map((e) => e.type)).toEqual([]);

    // Motion finishes before the snap; the player waits there until 2.0 s.
    const beforeSnap = evaluatePlayAtTime(play, 1.9).players[0];
    expect(beforeSnap.z).toBeCloseTo(-12, 6);
    expect(beforeSnap.speedYds).toBe(0);

    const live = evaluatePlayAtTime(play, 3.6);
    expect(live.phase).toBe('live');
    expect(live.firedEvents.map((e) => e.type)).toEqual(['SNAP', 'DROP_PLANT']);

    const ended = evaluatePlayAtTime(play, 6);
    expect(ended.phase).toBe('ended');
    expect(ended.firedEvents.map((e) => e.type)).toEqual(['SNAP', 'DROP_PLANT', 'PASS_RELEASE']);
  });

  it('chains segments: each segment starts where the previous one ended', () => {
    const play = makePlay([
      makeTrack(
        [
          seg({ id: 'a', startTime: 0, endTime: 1, waypoints: [[10, 0]] }),
          seg({ id: 'b', startTime: 1, endTime: 2, waypoints: [[0, 10]] }),
        ],
        [0, 0],
      ),
    ]);
    // Segment b starts at (10, 0) and ends at its waypoint (0, 10): halfway is (5, 5).
    const mid = evaluatePlayAtTime(play, 1.5).players[0];
    expect(mid.x).toBeCloseTo(5, 9);
    expect(mid.z).toBeCloseTo(5, 9);
    const end = evaluatePlayAtTime(play, 2.5).players[0];
    expect(end.x).toBeCloseTo(0, 9);
    expect(end.z).toBeCloseTo(10, 9);
  });

  it('picks up new waypoints when the document is edited (new document object)', () => {
    const first = makePlay([makeTrack([seg({ startTime: 0, endTime: 2, waypoints: [[0, 10]] })])]);
    const second = makePlay([makeTrack([seg({ startTime: 0, endTime: 2, waypoints: [[0, 30]] })])]);

    expect(evaluatePlayAtTime(first, 1).players[0].z).toBeCloseTo(5, 9);
    expect(evaluatePlayAtTime(second, 1).players[0].z).toBeCloseTo(15, 9);
  });

  it('handles empty segments and zero-length segments without NaN', () => {
    const play = makePlay([
      makeTrack([seg({ startTime: 0, endTime: 1, waypoints: [[2, 2]] })], [2, 2]),
      { ...makeTrack([], [3, 3]), id: 'p2' },
    ]);
    for (const t of [0, 0.5, 1, 2]) {
      const frame = evaluatePlayAtTime(play, t);
      for (const p of frame.players) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
        expect(Number.isFinite(p.yaw)).toBe(true);
      }
    }
    expect(evaluatePlayAtTime(play, 0.5).players[0].speedYds).toBe(0);
  });

  it('keeps the sample play valid: 11 on 11, finite positions for the whole timeline', () => {
    const offenseIds = SAMPLE_PLAY.offense.map((p) => p.id);
    const defenseIds = SAMPLE_PLAY.defense.map((p) => p.id);
    expect(offenseIds).toHaveLength(11);
    expect(defenseIds).toHaveLength(11);
    expect(new Set([...offenseIds, ...defenseIds]).size).toBe(22);

    for (const p of [...SAMPLE_PLAY.offense, ...SAMPLE_PLAY.defense]) {
      for (const s of p.segments) {
        expect(s.startTime).toBeGreaterThanOrEqual(0);
        expect(s.endTime).toBeLessThanOrEqual(SAMPLE_PLAY.duration);
        expect(s.endTime).toBeGreaterThan(s.startTime);
        expect(s.waypoints.length).toBeGreaterThan(0);
      }
    }

    for (let t = 0; t <= SAMPLE_PLAY.duration + 0.001; t += 0.05) {
      const frame = evaluatePlayAtTime(SAMPLE_PLAY, t);
      expect(frame.players).toHaveLength(22);
      for (const p of frame.players) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
        expect(Number.isFinite(p.yaw)).toBe(true);
        expect(Number.isFinite(p.speedYds)).toBe(true);
        // Nobody leaves the field area.
        expect(Math.abs(p.x)).toBeLessThan(27);
        expect(p.z).toBeGreaterThan(-12);
        expect(p.z).toBeLessThan(112);
      }
    }

    // The QB 5-step drop ends 6 yards behind his start point at DROP_PLANT,
    // and stays in front of the back line of the offense's own end zone (z = -10).
    const plant = SAMPLE_PLAY.events.find((e) => e.type === 'DROP_PLANT')!;
    const qbTrack = SAMPLE_PLAY.offense.find((p) => p.id === 'qb')!;
    const qbAtPlant = evaluatePlayAtTime(SAMPLE_PLAY, plant.time).players.find((p) => p.id === 'qb')!;
    expect(qbAtPlant.z).toBeCloseTo(qbTrack.startPos[1] - 6, 6);
    expect(qbAtPlant.z).toBeGreaterThan(-10);

    // The SNAP event matches snapTime.
    expect(SAMPLE_PLAY.events.find((e) => e.type === 'SNAP')!.time).toBe(SAMPLE_PLAY.snapTime);
  });
});
