import { describe, expect, it } from 'vitest';
import { SAMPLE_PLAY } from '../data/samplePlay';
import { PLAY_SCHEMA_VERSION, type PlayDocument, type PlayerTrack, type Vec2 } from '../types/play';
import {
  GAME,
  GameSim,
  NO_MOVE,
  feedbackRows,
  getAvailableRoles,
  type GameRoleId,
} from './gameSim';

// ---------------------------------------------------------------------------
// A small, deterministic test play:
//   QB drops from (0,-3) to (0,-7) and slides to (-0.5,-7).
//   WR1 runs a quick stem from (12,0) to (12,8), then sits there.
//   RB blocks, then swings to the flat. The corner is parked deep at (24,24).
// ---------------------------------------------------------------------------
function track(
  id: string,
  label: string,
  side: 'offense' | 'defense',
  number: number,
  startPos: Vec2,
  segs: { type: 'dropback' | 'stem' | 'break' | 'block' | 'zone' | 'blitz'; start: number; end: number; at: Vec2[]; smooth?: boolean }[],
): PlayerTrack {
  return {
    id,
    label,
    side,
    color: side === 'offense' ? '#4B2E83' : '#B7A57A',
    number,
    startPos,
    segments: segs.map((s, i) => ({
      id: `${id}-s${i + 1}`,
      type: s.type,
      startTime: s.start,
      endTime: s.end,
      easing: 'linear',
      waypoints: s.at,
      smooth: s.smooth ?? false,
    })),
  };
}

interface TestPlayOptions {
  qbStart?: Vec2;
  cb1?: PlayerTrack;
  cb2?: PlayerTrack;
  offenseExtras?: PlayerTrack[];
}

function testPlay(options: TestPlayOptions = {}): PlayDocument {
  const qbStart = options.qbStart ?? [0, -3];
  const offense: PlayerTrack[] = [
    track('qb', 'QB', 'offense', 12, qbStart, [
      { type: 'dropback', start: 2, end: 3.2, at: [[qbStart[0], qbStart[1] - 4]] },
      { type: 'dropback', start: 3.2, end: 4.6, at: [[qbStart[0] - 0.5, qbStart[1] - 4]] },
    ]),
    track('wr1', 'WR1', 'offense', 88, [12, 0], [{ type: 'stem', start: 2, end: 3.6, at: [[12, 8]] }]),
    track('rb', 'RB', 'offense', 22, [-3, -5], [
      { type: 'block', start: 2, end: 2.8, at: [[-3.5, -3]] },
      { type: 'break', start: 2.8, end: 4.5, at: [[-6, -1], [-9, 1]] },
      { type: 'break', start: 4.5, end: 6, at: [[-9.5, 1.4]] },
    ]),
    ...(options.offenseExtras ?? []),
  ];
  const defense: PlayerTrack[] = [
    options.cb1 ??
      track('cb1', 'CB1', 'defense', 21, [24, 24], [{ type: 'zone', start: 2, end: 6, at: [[24, 26]] }]),
    options.cb2 ?? track('de1', 'DE1', 'defense', 91, [3, 1], [{ type: 'blitz', start: 2, end: 4.8, at: [[1, -4]] }]),
  ];
  return {
    schemaVersion: PLAY_SCHEMA_VERSION,
    id: 'test-game-play',
    name: 'Test Game Play',
    category: 'pass',
    snapTime: 2,
    duration: 6,
    offense,
    defense,
    events: [
      { id: 'e-snap', time: 2, type: 'SNAP' },
      { id: 'e-ws', time: 3.0, type: 'THROW_WINDOW_START' },
      { id: 'e-plant', time: 3.2, type: 'DROP_PLANT' },
      { id: 'e-release', time: 3.7, type: 'PASS_RELEASE' },
      { id: 'e-we', time: 4.6, type: 'THROW_WINDOW_END' },
    ],
    coverageTag: 'Custom',
  };
}

const STEP = 1 / 600;

function advance(sim: GameSim, seconds: number, move = NO_MOVE, dt = STEP): void {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) sim.step(dt, move);
}

function advanceUntil(sim: GameSim, done: () => boolean, maxSeconds = 8, dt = STEP): boolean {
  const steps = Math.round(maxSeconds / dt);
  for (let i = 0; i < steps; i += 1) {
    if (done()) return true;
    sim.step(dt, NO_MOVE);
  }
  return done();
}

function player(sim: GameSim, id: string) {
  const p = sim.getSnapshot().players.find((q) => q.id === id);
  if (!p) throw new Error(`missing player ${id}`);
  return p;
}

/** Point the aim at a receiver, let the sim re-pick the target, then press. */
function aimAt(sim: GameSim, targetId: string): void {
  const snap = sim.getSnapshot();
  const qb = snap.players.find((p) => p.id === 'qb')!;
  const rec = snap.players.find((p) => p.id === targetId)!;
  const yaw = Math.atan2(rec.x - qb.x, rec.z - qb.z);
  // Mouse travel is the negative of the yaw change (mouse right = look right).
  sim.aim((snap.aimYaw - yaw) / GAME.aimYawPerPx, 0);
  sim.step(1 / 480, NO_MOVE);
  expect(sim.getSnapshot().targetId).toBe(targetId);
}

function makeSim(play: PlayDocument, role: GameRoleId = 'qb', control: 'auto' | 'wasd' = 'auto'): GameSim {
  return new GameSim({ play, role, control });
}

describe('GameSim setup and roles', () => {
  it('lists the QB and the eligible receivers that exist in the play', () => {
    expect(getAvailableRoles(SAMPLE_PLAY)).toEqual(['qb', 'rb', 'te', 'wr1', 'wr2', 'wr3']);
    const noWr = testPlay();
    expect(getAvailableRoles(noWr)).toEqual(['qb', 'rb', 'wr1']);
    const sim = new GameSim({ play: noWr, role: 'te', control: 'auto' });
    expect(sim.role).toBe('qb');
  });

  it('starts 1.5 s before the snap with the ball in the QB hand', () => {
    const sim = makeSim(testPlay());
    const snap = sim.getSnapshot();
    expect(snap.phase).toBe('pre-snap');
    expect(snap.time).toBeCloseTo(0.5, 9);
    expect(snap.ball.state).toBe('held');
    expect(snap.players).toHaveLength(5);
    expect(snap.result).toBeNull();
  });

  it('turns all the way around, clamps pitch, and uses one scale for both axes', () => {
    const sim = makeSim(testPlay());
    // Moving the mouse right turns the view right (yaw goes negative).
    sim.aim(100, 0); // 100 px of mouse travel
    expect(sim.getSnapshot().aimYaw).toBeCloseTo(-100 * GAME.aimYawPerPx, 9);
    sim.aim(Math.PI / GAME.aimYawPerPx - 100, 0); // half a turn in total: straight behind
    expect(Math.abs(sim.getSnapshot().aimYaw)).toBeCloseTo(Math.PI, 6);
    sim.aim(Math.PI / GAME.aimYawPerPx, 0); // and back to the front
    expect(sim.getSnapshot().aimYaw).toBeCloseTo(0, 6);
    expect(GAME.aimPitchPerPx).toBe(GAME.aimYawPerPx);
    sim.aim(0, 1e6);
    expect(sim.getSnapshot().aimPitch).toBeCloseTo(GAME.aimPitchMin, 9);
    sim.aim(0, -1e6);
    expect(sim.getSnapshot().aimPitch).toBeCloseTo(GAME.aimPitchMax, 9);
  });

  it('reset() puts the sim back to pre-snap', () => {
    const sim = makeSim(testPlay());
    advance(sim, 2.2, { forward: true, back: false, left: false, right: false });
    expect(sim.getSnapshot().phase).toBe('live');
    sim.reset();
    const snap = sim.getSnapshot();
    expect(snap.phase).toBe('pre-snap');
    expect(snap.time).toBeCloseTo(0.5, 9);
    expect(snap.ball.state).toBe('held');
    expect(snap.result).toBeNull();
  });
});

describe('automatic routes (no manual control)', () => {
  it('auto mode: the QB drops back on his own route and faces the aim after the plant', () => {
    const sim = makeSim(testPlay(), 'qb', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().phase === 'live');
    advance(sim, 0.6);
    // Linear easing: 0.6 / 1.2 of 4 yards is 2 yards back (within one 1/600 s test step).
    expect(player(sim, 'qb').z).toBeCloseTo(-5, 1);
    expect(player(sim, 'qb').yaw).toBeCloseTo(0, 6); // backpedals, eyes downfield
    expect(player(sim, 'qb').backpedal).toBe(true);

    advanceUntil(sim, () => sim.getSnapshot().time >= 3.21); // just past the 3.2 plant
    expect(player(sim, 'qb').z).toBeCloseTo(-7, 1);
    expect(player(sim, 'qb').yaw).toBeCloseTo(0, 6); // now facing where the player aims
  });

  it('the sample play QB plants 6 yards behind his start at DROP_PLANT', () => {
    const sim = makeSim(SAMPLE_PLAY, 'qb', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.5 - 1e-9);
    const qb = player(sim, 'qb');
    expect(qb.x).toBeCloseTo(0, 1);
    expect(qb.z).toBeCloseTo(-8.5, 1);
  });

  it('receivers run their routes from the play document', () => {
    const sim = makeSim(testPlay(), 'qb', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.2 - 1e-9);
    expect(player(sim, 'wr1').z).toBeCloseTo(6, 1);
    expect(player(sim, 'wr1').x).toBeCloseTo(12, 6);
  });
});

describe('WASD movement', () => {
  function liveWasd(role: GameRoleId = 'qb') {
    const sim = makeSim(testPlay(), role, 'wasd');
    advanceUntil(sim, () => sim.getSnapshot().phase === 'live');
    return sim;
  }

  it('W moves forward along the aim direction and D strafes right', () => {
    const sim = liveWasd('qb');
    const start = player(sim, 'qb');
    advance(sim, 0.5, { forward: true, back: false, left: false, right: false });
    const moved = player(sim, 'qb');
    expect(moved.z - start.z).toBeCloseTo(GAME.qbSpeedYds * 0.5, 1);
    expect(moved.x).toBeCloseTo(start.x, 6);

    const mid = player(sim, 'qb');
    advance(sim, 0.5, { forward: false, back: false, left: false, right: true });
    const strafed = player(sim, 'qb');
    // Facing +Z, the player's right is -X.
    expect(strafed.x - mid.x).toBeCloseTo(-GAME.qbSpeedYds * 0.5, 1);
    expect(strafed.z).toBeCloseTo(mid.z, 6);
  });

  it('S walks backward and the player stands still with no keys', () => {
    const sim = liveWasd('qb');
    const start = player(sim, 'qb');
    advance(sim, 0.5, { forward: false, back: true, left: false, right: false });
    expect(player(sim, 'qb').z - start.z).toBeCloseTo(-GAME.qbSpeedYds * 0.5, 1);
    const mid = player(sim, 'qb');
    advance(sim, 0.5);
    expect(player(sim, 'qb').z).toBeCloseTo(mid.z, 9);
    expect(player(sim, 'qb').x).toBeCloseTo(mid.x, 9);
  });

  it('turns movement with the aim', () => {
    const sim = liveWasd('qb');
    // Turning the mouse left looks toward +X (the offense's left).
    sim.aim(-Math.PI / 2 / GAME.aimYawPerPx, 0);
    const start = player(sim, 'qb');
    advance(sim, 0.5, { forward: true, back: false, left: false, right: false });
    const moved = player(sim, 'qb');
    expect(moved.x - start.x).toBeCloseTo(GAME.qbSpeedYds * 0.5, 1);
    expect(moved.z).toBeCloseTo(start.z, 5);
    expect(moved.yaw).toBeCloseTo(Math.PI / 2, 3);
  });

  it('a receiver moves faster than the QB and stays inside the field', () => {
    const sim = liveWasd('wr1');
    const start = player(sim, 'wr1');
    advance(sim, 0.5, { forward: false, back: false, left: true, right: false });
    const moved = player(sim, 'wr1');
    // Facing +Z, left is +X.
    expect(moved.x - start.x).toBeCloseTo(GAME.receiverSpeedYds * 0.5, 1);

    const long = liveWasd('wr1');
    advance(long, 8, { forward: false, back: false, left: true, right: false });
    expect(player(long, 'wr1').x).toBeCloseTo(GAME.moveBounds.maxAbsX, 6);
  });

  it('auto control ignores WASD keys', () => {
    const sim = makeSim(testPlay(), 'qb', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().phase === 'live');
    advance(sim, 0.6, { forward: true, back: false, left: false, right: false });
    expect(player(sim, 'qb').z).toBeCloseTo(-5, 1);
  });
});

describe('throwing and catching (QB role)', () => {
  it('aims at the receiver under the reticle', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().phase === 'live');
    advance(sim, 0.3);
    expect(sim.getSnapshot().targetId).toBeNull(); // aim is straight downfield, nobody there
    aimAt(sim, 'wr1');
    expect(sim.getSnapshot().targetId).toBe('wr1');
    expect(sim.getSnapshot().targetLabel).toBe('WR1');
  });

  it('throws a lead pass: on time, complete, on target', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.4 - 1e-9);
    aimAt(sim, 'wr1');
    sim.press();
    const thrown = sim.getSnapshot();
    expect(thrown.ball.state).toBe('air');
    expect(thrown.targetId).toBe('wr1');
    expect(thrown.result).toBeNull();

    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('complete');
    expect(result.receiverLabel).toBe('WR1');
    expect(result.releaseTime).toBeCloseTo(3.4, 1);
    expect(result.timingGrade).toBe('on-time');
    expect(result.timingDelta).toBeCloseTo(0.2, 1);
    expect(result.yardsGained).toBe(8);
    expect(result.separationYds).toBeGreaterThan(5);
    expect(result.leadMissYds).not.toBeNull();
    expect(result.leadMissYds!).toBeLessThan(0.3);
    expect(result.title).toBe('Complete — 8 yd gain');

    // The ball is frozen where the catch happened.
    const frozen = sim.getSnapshot();
    expect(frozen.ball.state).toBe('dead');
    const after = JSON.stringify(frozen.players);
    sim.step(1 / 60, NO_MOVE);
    expect(JSON.stringify(sim.getSnapshot().players)).toBe(after);
  });

  it('grades an early throw and a late throw', () => {
    const early = makeSim(testPlay());
    advanceUntil(early, () => early.getSnapshot().time >= 2.2 - 1e-9);
    aimAt(early, 'wr1');
    early.press();
    advanceUntil(early, () => early.getSnapshot().phase === 'result');
    expect(early.getSnapshot().result!.timingGrade).toBe('early');
    expect(early.getSnapshot().result!.kind).toBe('complete');

    const late = makeSim(testPlay());
    advanceUntil(late, () => late.getSnapshot().time >= 4.8 - 1e-9);
    aimAt(late, 'wr1');
    late.press();
    advanceUntil(late, () => late.getSnapshot().phase === 'result');
    expect(late.getSnapshot().result!.timingGrade).toBe('late');
  });

  it('tracks the flight with a trail that rises and falls', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.4 - 1e-9);
    aimAt(sim, 'wr1');
    sim.press();
    const startTrail = sim.getSnapshot().ball.trailM.length;
    let maxY = 0;
    advanceUntil(sim, () => {
      const b = sim.getSnapshot().ball;
      maxY = Math.max(maxY, b.yYds);
      return b.state !== 'air';
    });
    const ball = sim.getSnapshot().ball;
    expect(ball.trailM.length).toBeGreaterThan(startTrail);
    expect(ball.trailM.length).toBeLessThanOrEqual(GAME.trailMax);
    expect(maxY).toBeGreaterThan(1.9); // well above the 1.69 yd release height
    expect(ball.yYds).toBeGreaterThan(1); // caught at about chest height
  });

  it('a throw with no receiver under the reticle hits the turf', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.2 - 1e-9);
    // Empty space on the right (-X side), at a spot 12 yards away on the turf.
    const pitch = -Math.atan(GAME.eyeHeightM / (12 * 0.9144));
    sim.aim(1.4 / GAME.aimYawPerPx, (sim.getSnapshot().aimPitch - pitch) / GAME.aimPitchPerPx);
    sim.step(1 / 480, NO_MOVE);
    expect(sim.getSnapshot().targetId).toBeNull();
    sim.press();
    expect(sim.getSnapshot().ball.state).toBe('air');
    expect(sim.getSnapshot().targetId).toBeNull();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result', 5);
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('incomplete');
    expect(result.title).toContain('turf');
    expect(result.targetLabel).toBeNull();
    expect(result.leadMissYds).toBeNull();
    // It lands where the reticle pointed.
    const { ball, players } = sim.getSnapshot();
    const qb = players.find((p) => p.id === 'qb')!;
    expect(Math.hypot(ball.x - qb.x, ball.z - qb.z)).toBeCloseTo(12, 0);
  });

  it('a throw toward the sideline goes out of bounds', () => {
    const sim = makeSim(testPlay({ qbStart: [15, -3] }));
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.2 - 1e-9);
    sim.aim(-Math.PI / 2 / GAME.aimYawPerPx, 0); // straight toward +X, 20 yd away
    sim.step(1 / 480, NO_MOVE);
    expect(sim.getSnapshot().targetId).toBeNull();
    sim.press();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result', 5);
    expect(sim.getSnapshot().result!.kind).toBe('out-of-bounds');
  });

  it('a defender right on the receiver breaks up the pass', () => {
    // WR1 sits at (12, 8): a defender 1.1 yd past him is in position to break up the pass.
    const cb1 = track('cb1', 'CB1', 'defense', 21, [12, 9.1], [{ type: 'zone', start: 2, end: 6, at: [[12, 9.1]] }]);
    const sim = makeSim(testPlay({ cb1 }));
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.9 - 1e-9);
    aimAt(sim, 'wr1');
    sim.press();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('defended');
    expect(result.defenderLabel).toBe('CB1');
    expect(result.separationYds).toBeLessThanOrEqual(GAME.defendRadiusYds);
    expect(result.title).toContain('broken up');
  });

  it('a defender sitting on the catch point intercepts the pass', () => {
    const cb1 = track('cb1', 'CB1', 'defense', 21, [12, 8.05], [{ type: 'zone', start: 2, end: 6, at: [[12, 8.05]] }]);
    const sim = makeSim(testPlay({ cb1 }));
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.9 - 1e-9);
    aimAt(sim, 'wr1');
    sim.press();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    expect(sim.getSnapshot().result!.kind).toBe('interception');
  });

  it('holding the ball past the end of the play is a sack', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result', 8);
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('sack');
    expect(result.releaseTime).toBeNull();
    expect(result.timingGrade).toBe('none');
    expect(result.title).toContain('Sack');
    // Pressing after the play is over does nothing.
    sim.press();
    expect(sim.getSnapshot().result!.kind).toBe('sack');
  });

  it('cannot throw before the snap', () => {
    const sim = makeSim(testPlay());
    sim.press();
    expect(sim.getSnapshot().ball.state).toBe('held');
    expect(sim.getSnapshot().result).toBeNull();
  });
});

describe('playing as a receiver', () => {
  it('the simulated QB throws to you at PASS_RELEASE and a well-timed press catches it', () => {
    const sim = makeSim(testPlay(), 'wr1', 'auto');
    expect(sim.getSnapshot().controlledId).toBe('wr1');
    advanceUntil(sim, () => sim.getSnapshot().ball.state === 'air');
    expect(sim.getSnapshot().ball.state).toBe('air');
    expect(sim.getSnapshot().time).toBeGreaterThanOrEqual(3.7 - 1e-9);
    expect(sim.getSnapshot().targetId).toBe('wr1');

    // Press when the ball gets close.
    const armed = advanceUntil(sim, () => {
      const s = sim.getSnapshot();
      const rec = s.players.find((p) => p.id === 'wr1')!;
      return Math.hypot(s.ball.x - rec.x, s.ball.z - rec.z) <= 4;
    });
    expect(armed).toBe(true);
    sim.press();
    expect(sim.getSnapshot().catchArmed).toBe(true);

    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('complete');
    expect(result.receiverLabel).toBe('WR1');
    expect(result.pressed).toBe(true);
    expect(result.timingGrade).toBe('on-time');
    expect(result.pressDelta).toBeGreaterThan(0);
    expect(result.pressDelta!).toBeLessThanOrEqual(GAME.catchArmSeconds);
    expect(result.leadMissYds!).toBeLessThan(0.5);
  });

  it('no press means a drop', () => {
    const sim = makeSim(testPlay(), 'wr1', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('dropped');
    expect(result.pressed).toBe(false);
    expect(result.timingGrade).toBe('none');
    expect(result.detail).toContain('did not press');
  });

  it('pressing too early drops the pass', () => {
    const sim = makeSim(testPlay(), 'wr1', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.0 - 1e-9);
    sim.press();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const result = sim.getSnapshot().result!;
    expect(result.kind).toBe('dropped');
    expect(result.pressed).toBe(true);
    expect(result.timingGrade).toBe('early');
    expect(result.pressDelta!).toBeGreaterThan(GAME.catchArmSeconds);
    expect(result.detail).toContain('too early');
  });

  it('the QB still drops back on the play route while you run your route', () => {
    const sim = makeSim(testPlay(), 'wr1', 'auto');
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.2 - 1e-9);
    expect(player(sim, 'qb').z).toBeCloseTo(-7, 1);
    expect(player(sim, 'wr1').z).toBeCloseTo(6, 1);
  });

  it('with WASD the simulated QB leads your moving position', () => {
    const sim = makeSim(testPlay(), 'wr1', 'wasd');
    advanceUntil(sim, () => sim.getSnapshot().phase === 'live');
    advance(sim, 1.0, { forward: true, back: false, left: false, right: false });
    expect(player(sim, 'wr1').z).toBeCloseTo(7, 1);
    advanceUntil(sim, () => sim.getSnapshot().ball.state === 'air');
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result', 4);
    const result = sim.getSnapshot().result!;
    // Ball was aimed at where you were going; nobody pressed, so it is a drop.
    expect(result.kind).toBe('dropped');
    expect(result.separationYds).not.toBeNull();
  });
});

describe('feedbackRows', () => {
  it('gives timing, separation and lead rows for a QB', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().time >= 3.4 - 1e-9);
    aimAt(sim, 'wr1');
    sim.press();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const rows = feedbackRows(sim.getSnapshot().result!, 'qb');
    expect(rows.map((r) => r.label)).toEqual(['Throw timing', 'Separation', 'Lead accuracy']);
    expect(rows[0].grade).toBe('good');
    expect(rows[0].value).toContain('On time');
    expect(rows[0].value).toContain('+0.2');
    expect(rows[1].grade).toBe('good');
    expect(rows[2].grade).toBe('good');
  });

  it('reports a sack without timing, separation or lead values', () => {
    const sim = makeSim(testPlay());
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result', 8);
    const rows = feedbackRows(sim.getSnapshot().result!, 'qb');
    expect(rows[0]).toEqual({ label: 'Throw timing', value: 'No throw', grade: 'none' });
    expect(rows[1].value).toBe('—');
    expect(rows[2].value).toBe('—');
  });

  it('grades the catch press for a receiver', () => {
    const sim = makeSim(testPlay(), 'wr1', 'auto');
    advanceUntil(sim, () => {
      const s = sim.getSnapshot();
      const rec = s.players.find((p) => p.id === 'wr1')!;
      return s.ball.state === 'air' && Math.hypot(s.ball.x - rec.x, s.ball.z - rec.z) <= 4;
    });
    sim.press();
    advanceUntil(sim, () => sim.getSnapshot().phase === 'result');
    const rows = feedbackRows(sim.getSnapshot().result!, 'wr1');
    expect(rows[0].label).toBe('Catch timing');
    expect(rows[0].grade).toBe('good');
    expect(rows[0].value).toContain('pressed');
  });
});
