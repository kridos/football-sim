import { describe, expect, it } from 'vitest';
import { duplicatePlay } from '../sim/routeOps';
import { parsePlayJson, serializePlay, validatePlay } from './playIO';
import { isEligibleReceiver, playReads, readColor, READ_COLORS, withRead } from './reads';
import { STARTER_CONCEPTS, buildStarterPlay } from './starterPlays';

const play = buildStarterPlay('flood', 'Cover 3');

describe('read order', () => {
  it('gives every pass concept reads who run a route, and every run its ball carrier', () => {
    for (const concept of STARTER_CONCEPTS) {
      const offense = concept.buildOffense();
      expect(concept.reads.length === 1 || concept.category !== 'run', concept.id).toBe(true);
      expect(concept.reads.length, concept.id).toBeGreaterThan(0);
      for (const id of concept.reads) {
        expect(isEligibleReceiver(id)).toBe(true);
        const track = offense.find((t) => t.id === id);
        expect(track?.segments.some((s) => s.type !== 'block'), `${concept.id} ${id}`).toBe(true);
      }
    }
  });

  it('moves, adds and removes a read, and the others shift', () => {
    expect(playReads(play)).toEqual(['wr3', 'te', 'rb', 'wr2', 'wr1']);
    expect(withRead(play, 'rb', 0).reads).toEqual(['rb', 'wr3', 'te', 'wr2', 'wr1']);
    expect(withRead(play, 'wr3', null).reads).toEqual(['te', 'rb', 'wr2', 'wr1']);
    expect(readColor(playReads(play), 'te')).toBe(READ_COLORS[1]);
    expect(readColor(playReads(play), 'qb')).toBeNull();
  });

  it('keeps an emptied order empty, and fills in starter plays saved before reads existed', () => {
    expect(playReads({ ...play, reads: [] })).toEqual([]);
    expect(playReads({ ...play, reads: undefined })).toEqual(play.reads);
  });

  it('survives saving and copying, and rejects bad data', () => {
    const edited = withRead(play, 'rb', 0);
    const loaded = parsePlayJson(serializePlay(edited));
    expect(loaded.ok && loaded.play.reads).toEqual(edited.reads);
    expect(duplicatePlay(edited).reads).toEqual(edited.reads);
    for (const reads of [['nobody'], ['rb', 'rb'], 'rb', [1]]) expect(validatePlay({ ...play, reads }).ok).toBe(false);
  });
});
