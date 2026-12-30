import type { PlayDocument, PlayerTrack } from '../types/play';
import { clamp } from './units';

/**
 * Pure timeline edit helpers.
 *
 * Every edit returns a new PlayDocument (documents are immutable), so the
 * route-curve cache in evaluate.ts rebuilds only what changed. All times are
 * absolute play-timeline seconds.
 */

/** Snap grid for dragging segments and scrubbing, in seconds. */
export const SNAP_STEP_SECONDS = 0.1;

/** A segment can never be shorter than this many seconds. */
export const MIN_SEGMENT_SECONDS = 0.1;

export type SegmentEdge = 'move' | 'resize-start' | 'resize-end';

export interface SegmentTimes {
  startTime: number;
  endTime: number;
}

const roundMs = (value: number): number => Math.round(value * 1000) / 1000;

/** Round a time to the nearest snap step. */
export function snapToStep(time: number, step: number = SNAP_STEP_SECONDS): number {
  if (!(step > 0)) return roundMs(time);
  return roundMs(Math.round(time / step) * step);
}

/**
 * New start/end times for a segment after a drag of `deltaSeconds`.
 * - move: keeps the segment length and slides the whole block.
 * - resize-start / resize-end: moves one edge, never past the other edge.
 * Everything stays inside [0, duration] and segments stay at least
 * MIN_SEGMENT_SECONDS long.
 */
export function computeEditedTimes(
  origStart: number,
  origEnd: number,
  edge: SegmentEdge,
  deltaSeconds: number,
  duration: number,
  snap: boolean,
  step: number = SNAP_STEP_SECONDS,
): SegmentTimes {
  const finish = (value: number): number => (snap ? snapToStep(value, step) : roundMs(value));
  const total = Math.max(duration, 0);

  if (edge === 'move') {
    const length = Math.max(origEnd - origStart, MIN_SEGMENT_SECONDS);
    const latestStart = Math.max(0, total - length);
    const start = clamp(finish(origStart + deltaSeconds), 0, latestStart);
    const end = Math.min(total, start + length);
    return { startTime: roundMs(start), endTime: roundMs(end) };
  }

  if (edge === 'resize-start') {
    const latestStart = Math.max(0, Math.min(total, origEnd - MIN_SEGMENT_SECONDS));
    const start = clamp(finish(origStart + deltaSeconds), 0, latestStart);
    return { startTime: roundMs(start), endTime: roundMs(origEnd) };
  }

  const earliestEnd = Math.min(total, origStart + MIN_SEGMENT_SECONDS);
  const end = clamp(finish(origEnd + deltaSeconds), earliestEnd, total);
  return { startTime: roundMs(origStart), endTime: roundMs(end) };
}

function updateTrackTimes(
  tracks: PlayerTrack[],
  playerId: string,
  segmentId: string,
  times: SegmentTimes,
): PlayerTrack[] {
  let anyChanged = false;

  const next = tracks.map((track) => {
    if (track.id !== playerId) return track;
    let trackChanged = false;
    const segments = track.segments.map((segment) => {
      if (segment.id !== segmentId) return segment;
      if (segment.startTime === times.startTime && segment.endTime === times.endTime) return segment;
      trackChanged = true;
      return { ...segment, startTime: times.startTime, endTime: times.endTime };
    });
    if (!trackChanged) return track;
    anyChanged = true;
    return { ...track, segments };
  });

  return anyChanged ? next : tracks;
}

/**
 * Apply new start/end times to one segment. Returns the same document object
 * when the times did not change, otherwise a new document with only the
 * touched track and segment copied.
 */
export function updateSegmentTimesInPlay(
  play: PlayDocument,
  playerId: string,
  segmentId: string,
  times: SegmentTimes,
): PlayDocument {
  const offense = updateTrackTimes(play.offense, playerId, segmentId, times);
  const defense = updateTrackTimes(play.defense, playerId, segmentId, times);
  if (offense === play.offense && defense === play.defense) return play;
  return { ...play, offense, defense };
}
