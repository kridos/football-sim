import type { PlayDocument, PlayUnit } from '../types/play';

/** Only the side being taught shows its routes. The other side stays as dots. */
export function lessonDiagram(play: PlayDocument, unit: PlayUnit): PlayDocument {
  if (unit === 'special') return play;
  const other = unit === 'offense' ? 'defense' : 'offense';
  return { ...play, [other]: play[other].map((track) => ({ ...track, segments: [] })) };
}
