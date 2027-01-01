/**
 * Single source of truth for a play. Everything in the app (3D scene, timeline,
 * replay, QB mode, JSON import/export) reads and writes this schema.
 *
 * Field coordinate system (yards):
 *   X: sideline to sideline, -26.67 (left sideline) .. +26.67 (right sideline)
 *   Z: downfield, LOS = 0, offense drives toward +Z, backfield is -Z
 *   Y: height above the turf (turf = 0), only used for the ball in flight
 */

export const PLAY_SCHEMA_VERSION = 1 as const;

export type TeamSide = 'offense' | 'defense';

/** Field position on the turf in yards: [x, z]. */
export type Vec2 = [number, number];

/** 3D vector in meters: [x, y, z]. Used by ball physics. */
export type Vec3 = [number, number, number];

export type SegmentType = 'motion' | 'dropback' | 'stem' | 'break' | 'block' | 'zone' | 'blitz';

export type EasingName = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

export type EventType =
  | 'SNAP'
  | 'DROP_PLANT'
  | 'THROW_WINDOW_START'
  | 'THROW_WINDOW_END'
  | 'PASS_RELEASE'
  | 'KICK';

export type CoverageTag = 'Cover 0' | 'Cover 1' | 'Cover 2' | 'Cover 3' | 'Cover 4' | 'Man' | 'Blitz' | 'Custom';

export type PlayCategory = 'pass' | 'run' | 'play-action' | 'screen' | 'rpo' | 'other';

/** Which section of the playbook a play belongs to. */
export type PlayUnit = 'offense' | 'defense' | 'special';

export interface MoveSegment {
  id: string;
  type: SegmentType;
  /** Absolute play-timeline time in seconds when the segment starts. */
  startTime: number;
  /** Absolute play-timeline time in seconds when the segment ends. */
  endTime: number;
  easing: EasingName;
  /** Waypoints in absolute field yards [x, z]. The route starts at the end of the previous segment. */
  waypoints: Vec2[];
  /** true: smooth spline through the waypoints. false: straight polyline. */
  smooth: boolean;
}

export interface PlayerTrack {
  id: string;
  /** Position label shown in the UI, e.g. "QB", "WR1", "CB2". */
  label: string;
  side: TeamSide;
  /** Jersey color as a CSS hex string. */
  color: string;
  /** Optional jersey number for the procedural Canvas jersey texture. */
  number?: number;
  /** Alignment before the play starts, in field yards [x, z]. */
  startPos: Vec2;
  segments: MoveSegment[];
}

export interface TimelineEvent {
  id: string;
  /** Time on the play timeline in seconds. */
  time: number;
  type: EventType;
}

export interface PlayDocument {
  schemaVersion: typeof PLAY_SCHEMA_VERSION;
  id: string;
  name: string;
  category: PlayCategory;
  /** Playbook section. Plays saved before this field existed have none: read it with playUnit(). */
  unit?: PlayUnit;
  /** Yard line of the ball, 1..99 from the offense's own goal line. Read it with ballOnYard(). */
  ballOn?: number;
  /** Seconds on the play timeline when the ball is snapped. Earlier time is pre-snap motion. */
  snapTime: number;
  /** Total length of the play timeline in seconds. */
  duration: number;
  offense: PlayerTrack[];
  defense: PlayerTrack[];
  events: TimelineEvent[];
  coverageTag: CoverageTag;
  /** Receiver ids in the order the quarterback reads them. Read it with playReads(). */
  reads?: string[];
  /** What the play works against, in the coach's own words. The guide fills it in until then. */
  goodAgainst?: string;
  /** Anything else worth writing down. */
  notes?: string;
}

export const PLAY_UNITS: { id: PlayUnit; label: string }[] = [
  { id: 'offense', label: 'Offense' },
  { id: 'defense', label: 'Defense' },
  { id: 'special', label: 'Special Teams' },
];

export const playUnit = (play: Pick<PlayDocument, 'unit'>): PlayUnit => play.unit ?? 'offense';

/** The team a playbook page is about. On kicking plays that is the kicking team. */
export const ownSide = (play: Pick<PlayDocument, 'unit'>): TeamSide => (playUnit(play) === 'defense' ? 'defense' : 'offense');

/** The play's name without its opponent: "Smash — Cover 3" is Smash, and "Cover 3 vs Smash" is Cover 3. */
export const playTitle = (play: Pick<PlayDocument, 'unit' | 'name'>): string =>
  playUnit(play) === 'defense' ? play.name.replace(/ vs .*?(?= \(copy\)|$)/, '') : play.name.replace(/ — (Cover \d|Double A Blitz)/, '');

export const ballOnYard = (play: Pick<PlayDocument, 'ballOn'>): number => play.ballOn ?? 25;
