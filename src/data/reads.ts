import type { PlayDocument } from '../types/play';
import { identifyStarter, STARTER_CONCEPTS } from './starterPlays';

/** The quarterback's read order: who to look at first, second, and so on. */

export const MAX_READS = 5;
export const READ_NAMES = ['1st read', '2nd read', '3rd read', '4th read', '5th read'];
/** Bright enough for grass. The number is always shown too, so color is never the only cue. */
export const READ_COLORS = ['#ff5a3c', '#38bdf8', '#e879f9', '#5eead4', '#c4b5fd'];
/** Darker set for white paper. */
export const READ_COLORS_PAPER = ['#dc2626', '#0369a1', '#a21caf', '#0f766e', '#6d28d9'];

const NOT_ELIGIBLE = new Set(['qb', 'lt', 'lg', 'c', 'rg', 'rt']);
export const isEligibleReceiver = (id: string): boolean => !NOT_ELIGIBLE.has(id);

const NONE: readonly string[] = [];

/** Read order for a play. Starter plays saved before reads existed fall back to the concept's order. */
export function playReads(play: PlayDocument): readonly string[] {
  // A run always has a ball carrier, so an empty order there means it was never set.
  if (play.reads && (play.reads.length > 0 || play.category !== 'run')) return play.reads;
  const starter = identifyStarter(play.id);
  return STARTER_CONCEPTS.find((c) => c.id === starter?.conceptId)?.reads ?? NONE;
}

/** "1st read", or "Ball carrier" for the runner on a run play. */
export const readName = (play: PlayDocument, index: number): string | undefined =>
  play.category === 'run' && index === 0 ? 'Ball carrier' : READ_NAMES[index];

/** Color of a player's read, or null when the player is not in the order. */
export function readColor(reads: readonly string[], playerId: string, colors = READ_COLORS): string | null {
  return colors[reads.indexOf(playerId)] ?? null;
}

/** Put a receiver at a place in the order (0 = first), or take them out with null. The others shift. */
export function withRead(play: PlayDocument, playerId: string, place: number | null): PlayDocument {
  const reads = playReads(play).filter((id) => id !== playerId);
  if (place !== null) reads.splice(place, 0, playerId);
  return { ...play, reads: reads.slice(0, MAX_READS) };
}
