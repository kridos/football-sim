import { expect, it } from 'vitest';
import { GUIDE_GROUPS, lessonFor, matchupsFor } from './guide';
import { LEARN_CARDS } from './learn';

it('explains every play, with links that exist', () => {
  const ids = LEARN_CARDS.map((c) => c.id);
  expect(GUIDE_GROUPS.flatMap((g) => g.ids).sort()).toEqual([...ids].sort());
  for (const card of LEARN_CARDS) {
    const lesson = lessonFor(card.id);
    expect(lesson.steps.length, card.id).toBeGreaterThanOrEqual(3);
    for (const pair of lesson.pairs) {
      expect(ids, card.id).toContain(pair.id);
      expect(pair.id).not.toBe(card.id);
    }
    if (card.unit === 'special') continue;
    const { good, bad } = matchupsFor(card.id);
    expect(good.length, card.id).toBeGreaterThan(0);
    expect(bad.length, card.id).toBeGreaterThan(0);
  }
});

it('a coverage lists as weaknesses the plays that beat it', () => {
  expect(matchupsFor('Cover 2').bad.map((m) => m.id)).toContain('smash');
  expect(matchupsFor('Cover 2').good.map((m) => m.id)).toContain('mesh');
});
