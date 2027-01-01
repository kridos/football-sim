import { expect, it } from 'vitest';
import { playTitle } from '../types/play';
import { goodAgainst } from './guide';
import { MAX_NOTE, parsePlayJson, serializePlay } from './playIO';
import { buildDefenseCall, buildStarterPlay } from './starterPlays';

it('names a playbook page after its own team', () => {
  expect(playTitle(buildStarterPlay('smash', 'Cover 3'))).toBe('Smash');
  expect(playTitle(buildStarterPlay('mesh', 'Double A Blitz'))).toBe('Mesh');
  expect(playTitle(buildDefenseCall('Cover 3', 'smash'))).toBe('Cover 3');
  expect(playTitle({ unit: 'offense', name: 'Smash — Cover 3 (copy)' })).toBe('Smash (copy)');
  expect(playTitle({ unit: 'defense', name: 'Cover 3 vs Smash (copy)' })).toBe('Cover 3 (copy)');
});

it('describes what a play is good against until you write your own', () => {
  const play = buildStarterPlay('smash', 'Cover 3');
  expect(goodAgainst(play)).toContain('Cover 2: ');
  expect(goodAgainst({ ...play, goodAgainst: '' })).toBe('');
});

it('keeps notes in the file and rejects bad ones', () => {
  const play = { ...buildStarterPlay('smash', 'Cover 3'), goodAgainst: 'Cover 2', notes: 'Third and six\nWatch CB1' };
  expect(parsePlayJson(serializePlay(play))).toEqual({ ok: true, play });
  expect(parsePlayJson(JSON.stringify({ ...play, notes: 5 })).ok).toBe(false);
  expect(parsePlayJson(JSON.stringify({ ...play, notes: 'x'.repeat(MAX_NOTE + 1) })).ok).toBe(false);
});
