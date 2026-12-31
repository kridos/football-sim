import { describe, expect, it } from 'vitest';
import { evaluatePlayAtTime } from '../sim/evaluate';
import { updateWaypointInPlay } from '../sim/routeOps';
import { FIELD } from '../sim/units';
import { SAMPLE_PLAY } from './samplePlay';
import {
  STARTER_CONCEPTS,
  STARTER_COVERAGES,
  buildDefenseCall,
  buildStarterPlay,
  coverageTagFor,
  faceCoverage,
  identifyStarter,
  starterPlayId,
  type StarterCoverage,
} from './starterPlays';
import { parsePlayJson, serializePlay } from './playIO';

const allCombos = STARTER_CONCEPTS.flatMap((concept) =>
  STARTER_COVERAGES.map((coverage) => ({ concept, coverage })),
);

describe('starter play library', () => {
  it('has 13 concepts and six coverages = 78 plays', () => {
    expect(STARTER_CONCEPTS.map((c) => c.id)).toEqual([
      'smash',
      'flood',
      'mesh',
      'four-verticals',
      'stick',
      'dagger',
      'inside-zone',
      'power',
      'jet-sweep',
      'bootleg',
      'hb-screen',
      'glance-rpo',
      'speed-option',
    ]);
    expect(STARTER_COVERAGES).toEqual([
      'Cover 2',
      'Cover 3',
      'Cover 4',
      'Cover 1',
      'Cover 0',
      'Double A Blitz',
    ]);
    expect(allCombos).toHaveLength(78);
  });

  it('covers every play category, and the play category comes from the concept', () => {
    const byId = new Map(STARTER_CONCEPTS.map((c) => [c.id, c]));
    expect(byId.get('smash')?.category).toBe('pass');
    expect(byId.get('stick')?.category).toBe('pass');
    expect(byId.get('inside-zone')?.category).toBe('run');
    expect(byId.get('power')?.category).toBe('run');
    expect(byId.get('jet-sweep')?.category).toBe('run');
    expect(byId.get('bootleg')?.category).toBe('play-action');
    expect(byId.get('hb-screen')?.category).toBe('screen');
    expect(byId.get('glance-rpo')?.category).toBe('rpo');
    for (const { concept, coverage } of allCombos) {
      const play = buildStarterPlay(concept.id, coverage);
      expect(play.category).toBe(concept.category);
    }
    const categories = new Set(STARTER_CONCEPTS.map((c) => c.category));
    expect([...categories].sort()).toEqual(['pass', 'play-action', 'rpo', 'run', 'screen']);
  });

  it('gives every starter play its own id', () => {
    expect(new Set(allCombos.map(({ concept, coverage }) => starterPlayId(concept.id, coverage))).size).toBe(78);
  });

  it.each(STARTER_CONCEPTS)('$name is valid against every coverage, 11 on 11, with in-field routes', (concept) => {
    for (const coverage of STARTER_COVERAGES) {
      const play = buildStarterPlay(concept.id, coverage);
      expect(play.name).toBe(`${concept.name} — ${coverage}`);
      expect(play.coverageTag).toBe(coverageTagFor(coverage));
      expect(play.snapTime).toBe(2);
      expect(play.duration).toBe(6);

      const playerIds = [...play.offense, ...play.defense].map((p) => p.id);
      expect(playerIds).toHaveLength(22);
      expect(new Set(playerIds).size).toBe(22);
      expect(play.offense).toHaveLength(11);
      expect(play.defense).toHaveLength(11);
      expect(play.offense.every((p) => p.side === 'offense')).toBe(true);
      expect(play.defense.every((p) => p.side === 'defense')).toBe(true);

      for (const track of [...play.offense, ...play.defense]) {
        expect(track.segments.length).toBeGreaterThan(0);
        expect(Math.abs(track.startPos[0])).toBeLessThanOrEqual(FIELD.halfWidthYds);
        for (const s of track.segments) {
          expect(s.startTime).toBeGreaterThanOrEqual(0);
          expect(s.endTime).toBeLessThanOrEqual(play.duration);
          expect(s.endTime).toBeGreaterThan(s.startTime);
          expect(s.waypoints.length).toBeGreaterThan(0);
          for (const [x, z] of s.waypoints) {
            expect(Number.isFinite(x)).toBe(true);
            expect(Number.isFinite(z)).toBe(true);
            expect(Math.abs(x)).toBeLessThanOrEqual(FIELD.halfWidthYds);
            expect(z).toBeGreaterThanOrEqual(FIELD.offenseEndZoneBackZ);
            expect(z).toBeLessThanOrEqual(FIELD.defenseEndZoneBackZ);
          }
        }
      }

      // SNAP matches snapTime. The four original pass concepts use the sample
      // play events; every event is in timeline order and inside the play.
      expect(play.events.find((e) => e.type === 'SNAP')!.time).toBe(play.snapTime);
      if (['smash', 'flood', 'mesh', 'four-verticals'].includes(concept.id)) {
        expect(play.events.map((e) => e.type)).toEqual(SAMPLE_PLAY.events.map((e) => e.type));
      }
      const times = play.events.map((e) => e.time);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(Math.min(...times)).toBeGreaterThanOrEqual(play.snapTime);
      expect(Math.max(...times)).toBeLessThanOrEqual(play.duration);
      expect(new Set(play.events.map((e) => e.id)).size).toBe(play.events.length);
      // Pass-family plays have a release time; runs only have the snap.
      if (play.category !== 'run') {
        expect(play.events.some((e) => e.type === 'PASS_RELEASE')).toBe(true);
      }
      if (play.category === 'run') {
        expect(play.events.map((e) => e.type)).toEqual(['SNAP']);
      }

      // Evaluates cleanly for the whole timeline.
      for (let t = 0; t <= play.duration + 0.001; t += 0.25) {
        const frame = evaluatePlayAtTime(play, t);
        expect(frame.players).toHaveLength(22);
        for (const p of frame.players) {
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.z)).toBe(true);
          expect(Math.abs(p.x)).toBeLessThan(FIELD.halfWidthYds + 1);
          expect(p.z).toBeGreaterThan(FIELD.offenseEndZoneBackZ - 1);
          expect(p.z).toBeLessThan(FIELD.defenseEndZoneBackZ + 1);
        }
      }

      // Round-trips through the import validator.
      const parsed = parsePlayJson(serializePlay(play));
      expect(parsed.ok).toBe(true);
    }
  });

  it('each concept has a different offense and each coverage a different defense', () => {
    const offenseSignatures = STARTER_CONCEPTS.map((concept) =>
      JSON.stringify(buildStarterPlay(concept.id, 'Cover 2').offense),
    );
    expect(new Set(offenseSignatures).size).toBe(STARTER_CONCEPTS.length);

    const defenseSignatures = STARTER_COVERAGES.map((coverage) =>
      JSON.stringify(buildStarterPlay('smash', coverage).defense),
    );
    expect(new Set(defenseSignatures).size).toBe(STARTER_COVERAGES.length);
  });

  it('swapping coverage keeps the offense and swaps only the defense', () => {
    const c2 = buildStarterPlay('flood', 'Cover 2');
    const c3 = buildStarterPlay('flood', 'Cover 3');
    const c4 = buildStarterPlay('flood', 'Cover 4');
    const c1 = buildStarterPlay('flood', 'Cover 1');
    const c0 = buildStarterPlay('flood', 'Cover 0');
    const blitz = buildStarterPlay('flood', 'Double A Blitz');
    expect(c3.offense).toEqual(c2.offense);
    expect(c4.offense).toEqual(c2.offense);
    expect(c1.offense).toEqual(c2.offense);
    expect(c0.offense).toEqual(c2.offense);
    expect(blitz.offense).toEqual(c2.offense);
    expect(c3.defense).not.toEqual(c2.defense);
    expect(c4.defense).not.toEqual(c3.defense);
    expect(c1.defense).not.toEqual(c2.defense);
    expect(c0.defense).not.toEqual(c1.defense);
    expect(blitz.defense).not.toEqual(c0.defense);
    expect(blitz.defense).not.toEqual(c1.defense);
  });

  it('man coverages use the man and blitz tags that the JSON validator accepts', () => {
    expect(buildStarterPlay('mesh', 'Cover 1').coverageTag).toBe('Cover 1');
    expect(buildStarterPlay('mesh', 'Cover 0').coverageTag).toBe('Cover 0');
    expect(buildStarterPlay('mesh', 'Double A Blitz').coverageTag).toBe('Blitz');
    expect(parsePlayJson(serializePlay(buildStarterPlay('mesh', 'Double A Blitz'))).ok).toBe(true);
  });

  it('Cover 1 keeps five defenders in man with a deep free safety', () => {
    const play = buildStarterPlay('flood', 'Cover 1');
    const near = (t: number, db: string, man: string): number => {
      const frame = evaluatePlayAtTime(play, t);
      const d = frame.players.find((p) => p.id === db)!;
      const o = frame.players.find((p) => p.id === man)!;
      return Math.hypot(d.x - o.x, d.z - o.z);
    };
    // Corners play off with a cushion at the snap, then run with their man.
    expect(near(2.0, 'cb1', 'wr1')).toBeGreaterThan(5);
    expect(near(2.0, 'cb2', 'wr2')).toBeGreaterThan(5);
    for (const t of [3.2, 4.0, 4.8]) {
      expect(near(t, 'cb1', 'wr1')).toBeLessThan(4);
      expect(near(t, 'cb2', 'wr2')).toBeLessThan(4);
      expect(near(t, 'lb3', 'wr3')).toBeLessThan(5);
      expect(near(t, 'lb1', 'te')).toBeLessThan(5);
    }
    // Free safety stays deep; the strong safety robs the low hole.
    const frame = evaluatePlayAtTime(play, 3.4).players;
    expect(frame.find((p) => p.id === 'fs')!.z).toBeGreaterThan(15);
    const ssRobber = frame.find((p) => p.id === 'ss')!;
    expect(ssRobber.z).toBeGreaterThan(8);
    expect(ssRobber.z).toBeLessThan(14);
  });

  it('Cover 0 presses the corners and sends both safeties', () => {
    const play = buildStarterPlay('flood', 'Cover 0');
    const atSnap = evaluatePlayAtTime(play, 2.0).players;
    const cb1 = atSnap.find((p) => p.id === 'cb1')!;
    const wr1 = atSnap.find((p) => p.id === 'wr1')!;
    expect(Math.hypot(cb1.x - wr1.x, cb1.z - wr1.z)).toBeLessThan(2.5);
    const late = evaluatePlayAtTime(play, 4.4).players;
    for (const id of ['fs', 'ss']) {
      expect(late.find((p) => p.id === id)!.z).toBeLessThan(0);
    }
    // Five man defenders: the cornerbacks and the three linebackers.
    expect(play.defense).toHaveLength(11);
  });

  it('Double A Blitz sends both inside linebackers and walks the safeties down', () => {
    const play = buildStarterPlay('power', 'Double A Blitz');
    const atSnap = evaluatePlayAtTime(play, 2.0).players;
    for (const id of ['lb1', 'lb2']) {
      expect(atSnap.find((p) => p.id === id)!.segmentType).toBe('blitz');
    }
    const late = evaluatePlayAtTime(play, 4.5).players;
    expect(late.find((p) => p.id === 'lb1')!.z).toBeLessThan(0);
    expect(late.find((p) => p.id === 'lb2')!.z).toBeLessThan(0);
    // The safeties are in man, not in deep zones.
    const ss = atSnap.find((p) => p.id === 'ss')!;
    const fs = atSnap.find((p) => p.id === 'fs')!;
    expect(ss.z).toBeLessThan(6);
    expect(fs.z).toBeLessThan(6);
  });

  it('smash vs Cover 2 uses the sample play routes', () => {
    const smash2 = buildStarterPlay('smash', 'Cover 2');
    expect(smash2.offense).toEqual(SAMPLE_PLAY.offense);
    expect(smash2.defense).toEqual(SAMPLE_PLAY.defense);
  });

  it('builds fresh track objects every time (no shared mutation)', () => {
    const a = buildStarterPlay('mesh', 'Cover 3');
    const b = buildStarterPlay('mesh', 'Cover 3');
    expect(a).toEqual(b);
    expect(a.offense[0]).not.toBe(b.offense[0]);
    expect(a.defense[0]).not.toBe(b.defense[0]);
  });

  it('faceCoverage keeps edited routes and swaps the defense', () => {
    const base = buildStarterPlay('flood', 'Cover 2');
    const edited = updateWaypointInPlay(base, 'wr1', 'wr1-s1', 0, [15, 9]);
    const next = faceCoverage(edited, 'Cover 3');
    expect(next.offense).toEqual(edited.offense);
    expect(next.defense).toEqual(buildStarterPlay('flood', 'Cover 3').defense);
    expect(next.id).toBe(starterPlayId('flood', 'Cover 3'));
    // A user's own play keeps its identity.
    const own = faceCoverage({ ...edited, id: 'play-1', name: 'Mine' }, 'Cover 0');
    expect([own.id, own.name, own.coverageTag]).toEqual(['play-1', 'Mine', 'Cover 0']);
  });

  it('defense calls are saved separately from the same offensive matchup', () => {
    const call = buildDefenseCall('Cover 3', 'flood');
    expect(call.unit).toBe('defense');
    expect(call.id).not.toBe(starterPlayId('flood', 'Cover 3'));
    expect(identifyStarter(call.id)).toEqual({ conceptId: 'flood', coverage: 'Cover 3' });
  });

  it('identifies starter plays from their id', () => {
    for (const { concept, coverage } of allCombos) {
      expect(identifyStarter(starterPlayId(concept.id, coverage))).toEqual({
        conceptId: concept.id,
        coverage: coverage as StarterCoverage,
      });
    }
    expect(identifyStarter(SAMPLE_PLAY.id)).toEqual({ conceptId: 'smash', coverage: 'Cover 2' });
    expect(identifyStarter('play-1234')).toBeNull();
    expect(identifyStarter('starter-flood-cover2 (copy)')).toBeNull();
  });

  it('throws on an unknown concept', () => {
    // @ts-expect-error deliberate bad value
    expect(() => buildStarterPlay('screens', 'Cover 2')).toThrow(/Unknown starter concept/);
  });
});
