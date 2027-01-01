import { describe, expect, it } from 'vitest';
import { SPECIAL_PLAYS, type SpecialPlayId } from '../data/specialTeams';
import { NO_MOVE, defaultRole, type GameSnapshot, type MoveInput } from './gameSim';
import { KickSim, kickKind } from './kickSim';

const DT = 1 / 60;
const FORWARD = { ...NO_MOVE, forward: true };
const build = (id: SpecialPlayId) => SPECIAL_PLAYS.find((p) => p.id === id)!.build();
const make = (id: SpecialPlayId, role?: string, seed = 0.5) => new KickSim({ play: build(id), role, random: () => seed });
const me = (s: GameSnapshot) => s.players.find((p) => p.id === s.controlledId)!;

function finish(sim: KickSim, each?: (s: GameSnapshot) => MoveInput | void) {
  for (let i = 0; i < 2400 && sim.getSnapshot().phase !== 'result'; i += 1) sim.step(DT, each?.(sim.getSnapshot()) ?? NO_MOVE);
  return sim.getSnapshot().result!;
}
/** Stop the bar at this power. */
function kick(sim: KickSim, power: number) {
  for (let i = 0; i < 4000 && Math.abs(sim.getSnapshot().meter!.value - power) > 0.004; i += 1) sim.step(1 / 480);
  sim.press();
  return finish(sim);
}

describe('kicking plays', () => {
  it('knows its four kicks and starts you as the kicker', () => {
    expect(SPECIAL_PLAYS.map((p) => kickKind(p.build()))).toEqual(['kickoff', 'onside', 'punt', 'field-goal']);
    expect(SPECIAL_PLAYS.map((p) => defaultRole(p.build()))).toEqual(['k', 'k', 'p', 'k']);
  });

  it('every position on every kick plays to a result', () => {
    for (const { id, build: make_ } of SPECIAL_PLAYS) {
      const play = make_();
      for (const role of [play.offense[2].id, play.defense[0].id, 'ret']) {
        const result = finish(new KickSim({ play, role, random: () => 0.5 }));
        expect(result?.title, `${id} ${role}`).toBeTruthy();
        expect(result.rows.length).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it('waits for the kicker, and the power decides a field goal', () => {
    const sim = make('field-goal');
    const before = sim.getSnapshot().time;
    const drawn = sim.getVersion();
    for (let i = 0; i < 60; i += 1) sim.step(DT);
    // The display redraws on every frame the bar moves.
    expect(sim.getVersion() - drawn).toBe(60);
    expect(sim.getSnapshot()).toMatchObject({ time: before, phase: 'pre-snap' });
    expect(kick(make('field-goal'), 0.9)).toMatchObject({ title: "It's good!", good: true });
    expect(kick(make('field-goal'), 0.4).title).toContain('short');
    expect(kick(make('field-goal'), 0.99).title).toContain('wide');
  });

  it('the holder holds until the kick, and only then protects the kicker', () => {
    const sim = make('field-goal', 'h');
    expect(sim.goal).toContain('hold the ball');
    const start = me(sim.getSnapshot());
    const said = new Set<string>();
    finish(sim, (s) => {
      if (s.phase === 'live') said.add(sim.prompt().text);
      if (s.phase === 'live' && s.ball.state === 'held') expect(Math.hypot(me(s).x - start.x, me(s).z - start.z)).toBeLessThan(0.1);
      return FORWARD;
    });
    expect([...said]).toEqual(['Hold the ball for the kicker', 'Protect the kicker']);
  });

  it('misses on the side you aim at', () => {
    const sim = make('field-goal');
    sim.aim(120, 0); // mouse right
    expect(kick(sim, 0.9).title).toContain('wide right');
  });

  it('the returner catches with a click and runs the kick back with W', () => {
    const sim = make('kickoff', 'ret');
    sim.aimMode = 'auto';
    let caught = 0;
    const result = finish(sim, (s) => {
      if (s.ball.state === 'air' && s.marker && s.ball.yYds < 5) sim.press();
      if (s.holderId !== 'ret') return;
      caught ||= me(s).z;
      return FORWARD;
    });
    expect(caught).toBeGreaterThan(50);
    expect(result.rows[0].label).toBe('Return');
    expect(parseInt(result.rows[0].value, 10)).toBeGreaterThan(8);
  });

  it('no click means no catch', () => {
    const sim = make('punt', 'ret');
    let loose = false;
    finish(sim, (s) => void (loose ||= s.ball.state === 'air' && !s.marker && s.ball.yYds < 1));
    expect(loose).toBe(true);
  });

  it('Space calls a fair catch, and nobody can tackle you', () => {
    const sim = make('punt', 'ret');
    const result = finish(sim, (s) => {
      sim.give();
      if (s.ball.state === 'air' && s.marker && s.ball.yYds < 5) sim.press();
    });
    expect(result.title).toBe('Fair catch');
  });

  it('the coverage team can run down and make the tackle', () => {
    // Run at the returner and dive. Somebody else may get there first, but not every time.
    const won = ['cov4', 'cov6', 'cov7'].some((role) => {
      const sim = make('kickoff', role);
      sim.aimMode = 'auto';
      const result = finish(sim, (s) => {
        const him = s.players.find((p) => p.id === s.holderId);
        if (him && Math.hypot(him.x - me(s).x, him.z - me(s).z) < 4) sim.press();
        return s.phase === 'live' ? FORWARD : NO_MOVE;
      });
      return result.detail.includes('You made the tackle') && result.rows[0].label === 'Your play';
    });
    expect(won).toBe(true);
  });

  it('an edge rusher who gets to the ball in time blocks the kick', () => {
    const sim = make('field-goal', 'edge1');
    const inside = sim as unknown as { ctrl: object; field: { bodies: Map<string, object> } };
    const result = finish(sim, (s) => {
      if (s.time > 3.2 && !inside.ctrl) {
        inside.ctrl = { x: 0.4, z: -6, vx: 0, vz: 0 };
        Object.assign(inside.field.bodies.get('edge1')!, { x: 0.4, z: -6 });
      }
      if (s.time > 3.2) sim.press();
    });
    expect(result).toMatchObject({ title: 'Blocked!', good: true });
  });

  it('a well hit onside kick can bounce off the return team', () => {
    expect(kick(make('onside-kick', 'k', 0.3), 0.46).title).toBe('Kicking team keeps the ball!');
    expect(kick(make('onside-kick', 'k', 0.9), 0.46).title).toBe('Return team has the ball');
  });

  it('turns the field around for the return without moving anybody', () => {
    const sim = make('kickoff', 'cov1');
    let last: GameSnapshot | null = null;
    let jump = 0;
    finish(sim, (s) => {
      if (last) for (const p of s.players) {
        const was = last.players.find((q) => q.id === p.id)!;
        jump = Math.max(jump, Math.hypot(p.x - was.x, p.z - was.z));
        expect(p.side).toBe(was.side);
      }
      last = s;
    });
    expect(jump).toBeLessThan(0.6);
  });
});
