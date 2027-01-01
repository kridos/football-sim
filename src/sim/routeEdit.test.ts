import { describe, expect, it } from 'vitest';
import { manAssignments } from '../data/manCoverages';
import { validatePlay } from '../data/playIO';
import { playReads } from '../data/reads';
import { buildDefenseCall, buildStarterPlay } from '../data/starterPlays';
import type { PlayDocument } from '../types/play';
import { evaluatePlayerAtTime } from './evaluate';
import { addPoint, applyReadyRoute, canCurve, extendRoute, movePlayer, movePoint, readyRoutes, removePoint, routePoints, setCurve } from './routeEdit';

const play = buildStarterPlay('smash', 'Cover 3');
const track = (p: PlayDocument, id: string) => [...p.offense, ...p.defense].find((t) => t.id === id)!;
const points = (p: PlayDocument, id: string) => routePoints(track(p, id));
const at = (p: PlayDocument, id: string, t: number) => evaluatePlayerAtTime(p, id, t)!;

/** Saves, loads, and nobody runs faster than a person can. */
function sound(p: PlayDocument, id: string) {
  const checked = validatePlay(JSON.parse(JSON.stringify(p)));
  expect(checked.ok).toBe(true);
  const ends = track(p, id).segments;
  ends.forEach((s, i) => expect(s.startTime).toBeGreaterThanOrEqual(ends[i - 1]?.endTime ?? 0));
  expect(p.duration).toBeGreaterThan(ends.at(-1)?.endTime ?? 0);
}

describe('route editing', () => {
  it('a new point is a sharp break that leaves the rest of the route alone', () => {
    const before = points(play, 'wr1');
    const next = addPoint(play, 'wr1', 0, [20, 3]);
    const after = points(next, 'wr1');
    expect(after).toHaveLength(before.length + 1);
    expect(after[0]).toMatchObject({ at: [20, 3], curve: false });
    expect(at(next, 'wr1', 6).z).toBeCloseTo(at(play, 'wr1', 6).z, 2);
    sound(next, 'wr1');
  });

  it('a break can become a curve and go back', () => {
    const broken = movePoint(addPoint(play, 'wr1', 0, [20, 3]), 'wr1', 0, [14, 4]);
    const curved = setCurve(broken, 'wr1', 0, true);
    expect(points(curved, 'wr1')[0].curve).toBe(true);
    expect(track(curved, 'wr1').segments.length).toBe(track(broken, 'wr1').segments.length - 1);
    const back = setCurve(curved, 'wr1', 0, false);
    expect(points(back, 'wr1').map((p) => p.at)).toEqual(points(broken, 'wr1').map((p) => p.at));
    sound(curved, 'wr1');
    sound(back, 'wr1');
  });

  it('motion stays before the snap, and never curves into the route', () => {
    const list = points(play, 'wr3');
    const k = list.filter((p) => p.type === 'motion').length - 1;
    expect(k).toBeGreaterThanOrEqual(0);
    expect(canCurve(list, k)).toBe(false);
    let p = play;
    for (let i = k; i >= 0; i -= 1) p = removePoint(p, 'wr3', i);
    expect(track(p, 'wr3').segments[0].startTime).toBe(play.snapTime);
    sound(p, 'wr3');
  });

  it('a route can be extended again and again, at a speed a person can run', () => {
    let p = play;
    for (let i = 0; i < 4; i += 1) p = extendRoute(p, 'wr2');
    for (let t = p.snapTime; t < p.duration; t += 0.1) expect(at(p, 'wr2', t).speedYds).toBeLessThan(11);
    sound(p, 'wr2');
  });

  it('a route that reached the sideline turns up the field', () => {
    const out = movePoint(applyReadyRoute(play, 'wr2', 'out'), 'wr2', 1, [-40, 10]);
    const [edge, end] = points(extendRoute(out, 'wr2'), 'wr2').slice(-2);
    expect(end.at[0]).toBe(edge.at[0]);
    expect(end.at[1]).toBeGreaterThan(edge.at[1]);
  });

  it('every point can be removed, and the player can get a route again', () => {
    let p = play;
    while (points(p, 'te').length) p = removePoint(p, 'te', 0);
    expect(at(p, 'te', 5).z).toBe(track(p, 'te').startPos[1]);
    sound(p, 'te');
    const again = extendRoute(p, 'te');
    expect(at(again, 'te', 5).z).toBeGreaterThan(4);
    sound(again, 'te');
  });

  it('ready-made routes go the right way on both sides of the field', () => {
    for (const id of ['wr1', 'wr2', 'wr3', 'te', 'rb']) {
      for (const route of readyRoutes(play, id)) {
        const p = applyReadyRoute(play, id, route.id);
        sound(p, id);
        for (let t = p.snapTime; t < p.duration; t += 0.1) expect(at(p, id, t).speedYds).toBeLessThan(9);
      }
    }
    for (const id of ['wr1', 'wr2']) {
      const x = Math.abs(track(play, id).startPos[0]);
      expect(Math.abs(at(applyReadyRoute(play, id, 'post'), id, 9).x)).toBeLessThan(x - 4);
      expect(Math.abs(at(applyReadyRoute(play, id, 'corner'), id, 9).x)).toBeGreaterThan(x + 4);
    }
    const blocking = applyReadyRoute(play, 'rb', 'block');
    expect(playReads(blocking)).not.toContain('rb');
  });

  it('a man defender covers or rushes, and a zone defender gets a zone', () => {
    const man = buildDefenseCall('Cover 1', 'smash');
    const id = [...manAssignments(man).keys()][0];
    expect(readyRoutes(man, id).map((r) => r.id)).toEqual(['man', 'rush']);
    const rush = applyReadyRoute(man, id, 'rush');
    expect(manAssignments(rush).has(id)).toBe(false);
    expect(manAssignments(applyReadyRoute(rush, id, 'man')).has(id)).toBe(true);
    const zone = applyReadyRoute(play, 'cb1', 'zone-third');
    expect(at(zone, 'cb1', 9).z).toBeCloseTo(20, 1);
    sound(zone, 'cb1');
  });

  it('moving a player takes the route along and keeps him onside', () => {
    const moved = movePlayer(play, 'wr2', [-12, 4]);
    expect(track(moved, 'wr2').startPos[0]).toBeCloseTo(-12, 1);
    expect(track(moved, 'wr2').startPos[1]).toBeLessThanOrEqual(-0.45);
    const shift = (p: PlayDocument) => points(p, 'wr2').map((r) => r.at[0] - track(p, 'wr2').startPos[0]);
    shift(moved).forEach((d, i) => expect(d).toBeCloseTo(shift(play)[i], 1));
    expect(movePlayer(play, 'c', [5, -3])).toBe(play);
    sound(moved, 'wr2');
  });
});
