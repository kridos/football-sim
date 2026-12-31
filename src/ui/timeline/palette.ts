import type { EventType, SegmentType } from '../../types/play';

/** Accent colors for segment blocks, keyed by move type. */
export const SEGMENT_COLORS: Record<SegmentType, string> = {
  motion: '#c084fc',
  dropback: '#38bdf8',
  stem: '#34d399',
  break: '#fbbf24',
  block: '#94a3b8',
  zone: '#f472b6',
  blitz: '#f87171',
};

/** Colors for timeline event markers. */
export const EVENT_COLORS: Record<EventType, string> = {
  SNAP: '#fbbf24',
  DROP_PLANT: '#38bdf8',
  THROW_WINDOW_START: '#34d399',
  THROW_WINDOW_END: '#059669',
  PASS_RELEASE: '#e879f9',
  KICK: '#fb923c',
};

export const EVENT_LABELS: Record<EventType, string> = {
  SNAP: 'Snap',
  DROP_PLANT: 'Drop plant',
  THROW_WINDOW_START: 'Window opens',
  THROW_WINDOW_END: 'Window closes',
  PASS_RELEASE: 'Pass release',
  KICK: 'Kick',
};
