import { describe, expect, it } from 'vitest';
import { LEARN_CARDS } from '../data/learn';
import { validatePlay } from '../data/playIO';
import { SPECIAL_PLAYS } from '../data/specialTeams';
import { redrawManTracks } from '../data/manCoverages';
import { STARTER_COVERAGES, buildStarterPlay } from '../data/starterPlays';
import { playUnit, type PlayDocument } from '../types/play';
import { BLOCK_DISTANCE, evaluateWithContact, playBallPlan } from './contact';
import { evaluatePlayAtTime } from './evaluate';
import { playBallAt } from './playBall';
import { FIELD } from './units';

const flood = buildStarterPlay('flood', 'Cover 3');
const LINE = ['lt', 'lg', 'c', 'rg', 'rt'];
const RUSH = ['de1', 'dt1', 'dt2', 'de2'];

function closestPair(players: { id: string; x: number; z: number }[]): number {
  let min = Infinity;
  for (const o of players.filter((p) => LINE.includes(p.id))) {
    for (const d of players.filter((p) => RUSH.includes(p.id))) min = Math.min(min, Math.hypot(o.x - d.x, o.z - d.z));
  }
  return min;
}

describe('blocking contact', () => {
  it('stops linemen from running through each other', () => {
    let scripted = Infinity;
    let contact = Infinity;
    for (let t = 2; t <= 6; t += 0.1) {
      scripted = Math.min(scripted, closestPair(evaluatePlayAtTime(flood, t).players));
      contact = Math.min(contact, closestPair(evaluateWithContact(flood, t).players));
    }
    expect(scripted).toBeLessThan(0.6);
    expect(contact).toBeGreaterThan(BLOCK_DISTANCE - 0.15);
  });

  it('blocks all four rushers on a pass play while the pocket slowly closes', () => {
    const z = (t: number, id: string) => evaluateWithContact(flood, t).players.find((p) => p.id === id)!;
    for (const id of ['de1', 'dt1', 'dt2', 'de2']) {
      expect(z(3.2, id).engagedWith).not.toBeNull();
      expect(z(4.5, id).engagedWith).not.toBeNull();
      expect(z(4.5, id).z).toBeLessThan(z(3.2, id).z - 0.5);
    }
  });

  it('leaves receivers on their routes and gives the same frame when scrubbing back', () => {
    const at = (t: number) => evaluateWithContact(flood, t).players;
    const first = at(3.3);
    at(5.5);
    expect(at(3.3)).toEqual(first);
    const wr = first.find((p) => p.id === 'wr2')!;
    const route = evaluatePlayAtTime(flood, 3.3).players.find((p) => p.id === 'wr2')!;
    expect([wr.x, wr.z]).toEqual([route.x, route.z]);
  });

  it('never moves a player in a jump', () => {
    let prev = evaluateWithContact(flood, 0).players;
    for (let t = 1 / 60; t <= 6; t += 1 / 60) {
      const next = evaluateWithContact(flood, t).players;
      next.forEach((p, i) => expect(Math.hypot(p.x - prev[i].x, p.z - prev[i].z)).toBeLessThan(0.6));
      prev = next;
    }
  });
});

describe('studio ball', () => {
  it('goes from the turf to the QB to a receiver', () => {
    expect(playBallAt(flood, 0).position).toEqual([0, 0.17, 0]);
    const near = (t: number, id: string) => {
      const p = evaluateWithContact(flood, t).players.find((q) => q.id === id)!;
      const [x, , z] = playBallAt(flood, t).position;
      return Math.hypot(x - p.x, z - p.z);
    };
    expect(near(3, 'qb')).toBeLessThan(0.5);
    expect(playBallAt(flood, 4.2).flying).toBe(true);
    expect(Math.min(...['wr1', 'wr2', 'wr3', 'te', 'rb'].map((id) => near(5.9, id)))).toBeLessThan(0.5);
  });

  it('hands off on runs and pitches on the speed option', () => {
    for (const [concept, runner] of [['inside-zone', 'rb'], ['jet-sweep', 'wr2'], ['speed-option', 'rb']] as const) {
      const play = buildStarterPlay(concept, 'Cover 3');
      const p = evaluateWithContact(play, 5).players.find((q) => q.id === runner)!;
      const [x, , z] = playBallAt(play, 5).position;
      expect(Math.hypot(x - p.x, z - p.z), concept).toBeLessThan(0.5);
    }
  });

  it('kicks the field goal between the posts', () => {
    const play = SPECIAL_PLAYS.find((p) => p.id === 'field-goal')!.build();
    const [x, y, z] = playBallAt(play, play.duration).position;
    expect(Math.abs(x)).toBeLessThan(FIELD.goalPostWidthYds / 2);
    expect(y).toBeGreaterThan(FIELD.goalPostCrossbarYds);
    expect(z).toBe(110 - 80);
  });
});

describe('special teams and learn cards', () => {
  it.each(LEARN_CARDS)('$name builds a valid 11 on 11 play in its own section', (card) => {
    const play = card.build();
    expect(playUnit(play)).toBe(card.unit);
    expect([play.offense.length, play.defense.length]).toEqual([11, 11]);
    const parsed = validatePlay(JSON.parse(JSON.stringify(play)));
    expect(parsed).toEqual({ ok: true, play });
    for (const t of [0, 2, 4, play.duration]) {
      for (const p of evaluateWithContact(play, t).players) {
        expect(Math.abs(p.x), `${p.id} at ${t}`).toBeLessThanOrEqual(FIELD.halfWidthYds);
      }
    }
  });

  it('reads old plays as offense and rejects a bad unit or ball spot', () => {
    const { unit: _unit, ...old } = flood;
    expect(validatePlay(old).ok).toBe(true);
    expect(playUnit(old as typeof flood)).toBe('offense');
    expect(validatePlay({ ...flood, unit: 'bench' }).ok).toBe(false);
    expect(validatePlay({ ...flood, ballOn: 140 }).ok).toBe(false);
  });
});

describe('defense and blocking', () => {
  const RUNS = ['inside-zone', 'power', 'jet-sweep', 'speed-option'] as const;
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  const at = (play: PlayDocument, t: number) => new Map(evaluateWithContact(play, t).players.map((p) => [p.id, p]));

  it('keeps man defenders with their receiver, also after his route is changed', () => {
    const play = buildStarterPlay('smash', 'Cover 1');
    // WR1 now runs a deep in-route, but the defense is still the one drawn for his hitch.
    const edited = {
      ...play,
      offense: play.offense.map((t) =>
        t.id === 'wr1'
          ? { ...t, segments: [{ ...t.segments[0], endTime: 3.4, waypoints: [[20, 11]] as [number, number][] }, { ...t.segments[1], startTime: 3.4, endTime: 5, waypoints: [[8, 12]] as [number, number][] }] }
          : t,
      ),
    };
    for (const t of [3.5, 3.9]) {
      const p = at(edited, t);
      expect(dist(p.get('cb1')!, p.get('wr1')!), `at ${t}`).toBeLessThan(3);
    }
    const redrawn = redrawManTracks(edited).defense.find((t) => t.id === 'cb1')!;
    expect(redrawn.segments.at(-1)!.waypoints.at(-1)![0]).toBeLessThan(9);
  });

  it('blocks the line and tackles the runner on every run, against every coverage', () => {
    for (const concept of RUNS) {
      for (const coverage of STARTER_COVERAGES) {
        const play = buildStarterPlay(concept, coverage);
        const name = `${concept} ${coverage}`;
        const early = at(play, 2.5);
        const engaged = ['lt', 'lg', 'c', 'rg', 'rt', 'te'].filter((id) => early.get(id)!.engagedWith);
        expect(engaged.length, name).toBeGreaterThanOrEqual(3);
        const end = [...at(play, play.duration).values()].filter((p) => p.down);
        expect(end.map((p) => p.side).sort(), name).toEqual(['defense', 'offense']);
        expect(end.find((p) => p.side === 'offense')!.id, name).toBe(playBallPlan(play).run?.to ?? 'qb');
      }
    }
  });

  it('sends the defense to whoever catches the ball', () => {
    for (const concept of ['smash', 'stick', 'four-verticals', 'hb-screen'] as const) {
      const play = buildStarterPlay(concept, 'Cover 3');
      const { pass } = playBallPlan(play);
      const t = pass!.end + 0.8;
      const live = at(play, t);
      const ball = live.get(pass!.target)!;
      const average = (players: Iterable<{ side: string; x: number; z: number }>) => {
        const gaps = [...players].filter((d) => d.side === 'defense').map((d) => dist(d, ball));
        return gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
      };
      // Closer to the ball than the drops drawn for them would leave them.
      expect(average(live.values()), concept).toBeLessThan(average(evaluatePlayAtTime(play, t).players) - 1);
    }
  });
});

it('receivers stop their routes and block once a teammate has the ball', () => {
  const play = buildStarterPlay('inside-zone', 'Cover 1');
  const at = (t: number) => evaluateWithContact(play, t).players;
  const busy = Math.max(...[2.8, 3.1, 3.4, 3.7].map((t) => at(t).filter((p) => p.side === 'offense' && p.engagedWith).length));
  // The five linemen and the tight end, plus somebody else.
  expect(busy).toBeGreaterThanOrEqual(7);
});
