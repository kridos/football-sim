import { HUSKIES_GOLD, HUSKIES_PURPLE } from './teams';
import type {
  EasingName,
  EventType,
  PlayerTrack,
  SegmentType,
  TeamSide,
  TimelineEvent,
  Vec2,
} from '../types/play';

/**
 * Small builders shared by every play document (sample play and starter
 * library). They keep the play data files short and consistent.
 */

/** Washington Huskies jersey colors: purple for the offense, gold for the defense. */
export const OFFENSE_COLOR = HUSKIES_PURPLE;
export const DEFENSE_COLOR = HUSKIES_GOLD;

export interface SegmentInit {
  type: SegmentType;
  start: number;
  end: number;
  /** Waypoints [x, z] in absolute field yards. */
  at: Vec2[];
  easing?: EasingName;
  smooth?: boolean;
}

/** Build one player track from short segment descriptions. */
export function makeTrack(
  id: string,
  label: string,
  side: TeamSide,
  number: number,
  startPos: Vec2,
  segs: SegmentInit[],
): PlayerTrack {
  return {
    id,
    label,
    side,
    color: side === 'offense' ? OFFENSE_COLOR : DEFENSE_COLOR,
    number,
    startPos,
    segments: segs.map((s, i) => ({
      id: `${id}-s${i + 1}`,
      type: s.type,
      startTime: s.start,
      endTime: s.end,
      easing: s.easing ?? 'linear',
      waypoints: s.at,
      smooth: s.smooth ?? true,
    })),
  };
}

/** Build one timeline event. */
export function makeEvent(id: string, type: EventType, time: number): TimelineEvent {
  return { id, type, time };
}
