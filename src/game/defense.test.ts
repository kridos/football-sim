import { describe, expect, it } from 'vitest';
import { buildDefenseCall, buildStarterPlay } from '../data/starterPlays';
import { GameSim, NO_MOVE, defaultRole, roleGroups, type GameSnapshot } from './gameSim';
import { Lunge } from './steer';

const DT = 1 / 60;
const FORWARD = { ...NO_MOVE, forward: true };
const PX = 0.0022;

const me = (s: GameSnapshot) => s.players.find((p) => p.id === s.controlledId)!;
/** Look at a spot, so W runs to it. */
function lookAt(sim: GameSim, x: number, z: number): void {
  const snap = sim.getSnapshot();
  const turn = Math.atan2(x - me(snap).x, z - me(snap).z) - snap.aimYaw;
  sim.aim(-Math.atan2(Math.sin(turn), Math.cos(turn)) / PX, 0);
}
function until(sim: GameSim, done: (s: GameSnapshot) => boolean, each?: () => void): void {
  for (let i = 0; i < 1800 && !done(sim.getSnapshot()); i += 1) {
    each?.();
    sim.step(DT, sim.getSnapshot().phase === 'live' && each ? FORWARD : NO_MOVE);
  }
  expect(done(sim.getSnapshot())).toBe(true);
}

describe('playing defense', () => {
  it('starts you on defense for a defense call, and offers both teams everywhere', () => {
    const call = buildDefenseCall('Cover 1', 'smash');
    expect(defaultRole(call)).toBe('lb1');
    expect(roleGroups(call).map((g) => g.title)).toEqual(['Defense', 'Offense']);
    expect(roleGroups(call)[0].roles).toHaveLength(11);
    expect(defaultRole(buildStarterPlay('smash', 'Cover 1'))).toBe('qb');
  });

  it('does your job for you until you move: a man defender stays with his receiver', () => {
    const sim = new GameSim({ play: buildDefenseCall('Cover 1', 'smash'), role: 'cb1', control: 'auto' });
    expect(sim.jobText).toContain('Cover WR1');
    until(sim, (s) => s.time >= 3.2);
    const s = sim.getSnapshot();
    const wr = s.players.find((p) => p.id === 'wr1')!;
    expect(s.marker).toMatchObject({ x: expect.closeTo(wr.x, 1), z: expect.closeTo(wr.z, 1) });
    expect(Math.hypot(me(s).x - wr.x, me(s).z - wr.z)).toBeLessThan(4);
  });

  it('you can chase down and tackle a runner', () => {
    const play = buildDefenseCall('Cover 3', 'inside-zone');
    const won = ['lb1', 'lb2', 'ss'].some((role) => {
      const sim = new GameSim({ play, role, control: 'wasd' });
      until(sim, (s) => s.phase === 'result', () => {
        const s = sim.getSnapshot();
        const him = s.players.find((p) => p.id === (s.holderId === 'qb' ? 'rb' : s.holderId)) ?? me(s);
        lookAt(sim, him.x, him.z);
        if (s.blocked || Math.hypot(him.x - me(s).x, him.z - me(s).z) < 4) sim.press();
      });
      const result = sim.getSnapshot().result!;
      return result.detail.includes('You made the tackle') && result.rows[1].grade === 'good';
    });
    expect(won).toBe(true);
  });

  it('a click in front of the receiver picks off the pass, and without one it does not', () => {
    const play = buildDefenseCall('Cover 3', 'flood');
    const run = (click: boolean) => {
      const sim = new GameSim({ play, role: 'cb1', control: 'auto' });
      until(sim, (s) => s.ball.state === 'air');
      const { marker } = sim.getSnapshot();
      // Put yourself where the ball comes down.
      const inside = sim as unknown as { ctrl: object; field: { bodies: Map<string, object> } };
      inside.ctrl = { ...marker, vx: 0, vz: 0 };
      Object.assign(inside.field.bodies.get('cb1')!, marker);
      for (let i = 0; i < 300 && sim.getSnapshot().ball.state === 'air'; i += 1) {
        if (click) sim.press();
        sim.step(DT);
      }
      return sim.getSnapshot().result;
    };
    expect(run(true)).toMatchObject({ kind: 'interception', good: true });
    expect(run(false)?.kind).not.toBe('interception');
  });

  it('clicking gets a blocked lineman free', () => {
    const sim = new GameSim({ play: buildDefenseCall('Cover 3', 'flood'), role: 'dt1', control: 'auto' });
    until(sim, (s) => s.blocked);
    for (let i = 0; i < 6; i += 1) sim.press();
    sim.step(DT);
    expect(sim.getSnapshot().blocked).toBe(false);
  });

  it('a dive is quick, then costs speed', () => {
    const lunge = new Lunge();
    const ctrl = { x: 0, z: 0, vx: 0, vz: 0 };
    lunge.start(1);
    expect(lunge.drive(ctrl, { x: 0, z: 3 }, 1.1, 0.1)).toBe(true);
    expect(ctrl.z).toBeCloseTo(1);
    expect(lunge.drive(ctrl, { x: 0, z: 3 }, 1.5, 0.1)).toBe(false);
    expect(lunge.pace(1.5)).toBeLessThan(1);
    expect(lunge.pace(2.1)).toBe(1);
  });
});
