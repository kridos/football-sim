import * as THREE from 'three';
import type {
  EasingName,
  PlayDocument,
  PlayerTrack,
  SegmentType,
  TeamSide,
  TimelineEvent,
  Vec2,
} from '../types/play';
import { applyEasing } from './easing';
import { createRouteCurve, yawFromTangent } from './route';
import { clamp } from './units';

/**
 * Pure play evaluator.
 *
 * evaluatePlayAtTime(play, t) returns the state of every player at time t.
 * It does not touch React or the scene graph, so the 3D loop can call it once
 * per frame inside useFrame without triggering any React re-render.
 *
 * Compiled route curves are memoized per PlayDocument object (WeakMap). Play
 * documents are treated as immutable: editing a waypoint creates a new
 * document object, which rebuilds the curves and their arc-length tables.
 */

export type PlayPhase = 'pre-snap' | 'live' | 'ended';

export interface PlayerFrame {
  id: string;
  label: string;
  side: TeamSide;
  color: string;
  number: number | null;
  /** Position in field yards. y is height above turf (0 for players). */
  x: number;
  y: number;
  z: number;
  /** Heading in radians: 0 faces +Z (downfield), PI/2 faces +X. */
  yaw: number;
  /** Instantaneous speed along the route in yards per second. */
  speedYds: number;
  segmentId: string | null;
  segmentType: SegmentType | null;
  /** Progress 0..1 through the active segment (1 when holding at the end). */
  progress: number;
}

export interface PlayFrame {
  time: number;
  phase: PlayPhase;
  snapTime: number;
  duration: number;
  players: PlayerFrame[];
  /** Events whose time is <= the frame time. */
  firedEvents: TimelineEvent[];
}

interface CompiledSegment {
  id: string;
  type: SegmentType;
  startTime: number;
  endTime: number;
  duration: number;
  easing: EasingName;
  curve: THREE.Curve<THREE.Vector3> | null;
  lengthYds: number;
  from: Vec2;
  to: Vec2;
  startYaw: number;
  endYaw: number;
}

interface CompiledPlayer {
  track: PlayerTrack;
  baseYaw: number;
  segments: CompiledSegment[];
}

export interface CompiledPlay {
  play: PlayDocument;
  players: CompiledPlayer[];
  events: TimelineEvent[];
}

const compileCache = new WeakMap<PlayDocument, CompiledPlay>();

export function baseYawFor(side: TeamSide): number {
  return side === 'offense' ? 0 : Math.PI;
}

function compareSegments(a: { startTime: number; endTime: number }, b: { startTime: number; endTime: number }): number {
  return a.startTime - b.startTime || a.endTime - b.endTime;
}

function compilePlayer(track: PlayerTrack): CompiledPlayer {
  const baseYaw = baseYawFor(track.side);
  const sorted = [...track.segments].sort(compareSegments);

  let cursor: Vec2 = [track.startPos[0], track.startPos[1]];
  let cursorYaw = baseYaw;
  const segments: CompiledSegment[] = [];

  for (const seg of sorted) {
    const duration = seg.endTime - seg.startTime;
    if (seg.waypoints.length === 0 || !(duration > 0)) continue;

    const curve = createRouteCurve(cursor, seg.waypoints, seg.smooth);
    const lengthYds = curve ? curve.getLength() : 0;
    const from: Vec2 = [cursor[0], cursor[1]];

    let startYaw = cursorYaw;
    let endYaw = cursorYaw;
    if (curve && lengthYds > 1e-9) {
      const p0 = curve.getPointAt(0);
      const t0 = curve.getTangentAt(0);
      startYaw = yawFromTangent(t0.x, t0.z, cursorYaw);
      const p1 = curve.getPointAt(1);
      const t1 = curve.getTangentAt(1);
      endYaw = yawFromTangent(t1.x, t1.z, startYaw);
      cursor = [p1.x, p1.z];
      void p0;
    } else {
      const last = seg.waypoints[seg.waypoints.length - 1];
      cursor = [last[0], last[1]];
    }
    cursorYaw = endYaw;

    segments.push({
      id: seg.id,
      type: seg.type,
      startTime: seg.startTime,
      endTime: seg.endTime,
      duration,
      easing: seg.easing,
      curve: curve && lengthYds > 1e-9 ? curve : null,
      lengthYds,
      from,
      to: [cursor[0], cursor[1]],
      startYaw,
      endYaw,
    });
  }

  return { track, baseYaw, segments };
}

/** Compile a play document into route curves. Memoized per document object. */
export function compilePlay(play: PlayDocument): CompiledPlay {
  const players = [...play.offense, ...play.defense].map(compilePlayer);
  const events = [...play.events].sort((a, b) => a.time - b.time);
  return { play, players, events };
}

export function getCompiledPlay(play: PlayDocument): CompiledPlay {
  let compiled = compileCache.get(play);
  if (!compiled) {
    compiled = compilePlay(play);
    compileCache.set(play, compiled);
  }
  return compiled;
}

function evaluatePlayer(player: CompiledPlayer, track: PlayerTrack, t: number): PlayerFrame {
  const base = {
    id: track.id,
    label: track.label,
    side: track.side,
    color: track.color,
    number: track.number ?? null,
  };

  let lastEnded: CompiledSegment | null = null;

  for (const seg of player.segments) {
    if (t >= seg.endTime) {
      lastEnded = seg;
      continue;
    }
    if (t >= seg.startTime) {
      const progress = clamp((t - seg.startTime) / seg.duration, 0, 1);
      const eased = applyEasing(seg.easing, progress);

      if (seg.curve) {
        const pos = seg.curve.getPointAt(clamp(eased, 0, 1));
        const tan = seg.curve.getTangentAt(clamp(eased, 0, 1));
        const yaw = yawFromTangent(tan.x, tan.z, progress < 0.5 ? seg.startYaw : seg.endYaw);

        const eps = 1e-3;
        const lo = Math.max(0, progress - eps);
        const hi = Math.min(1, progress + eps);
        const slope = (applyEasing(seg.easing, hi) - applyEasing(seg.easing, lo)) / (hi - lo);
        const speedYds = (slope * seg.lengthYds) / seg.duration;

        return {
          ...base,
          x: pos.x,
          y: 0,
          z: pos.z,
          yaw,
          speedYds,
          segmentId: seg.id,
          segmentType: seg.type,
          progress,
        };
      }

      // Degenerate segment (zero length): the player stands on the segment start.
      return {
        ...base,
        x: seg.from[0],
        y: 0,
        z: seg.from[1],
        yaw: seg.startYaw,
        speedYds: 0,
        segmentId: seg.id,
        segmentType: seg.type,
        progress,
      };
    }
    break; // this segment starts later and no earlier one is active
  }

  if (lastEnded) {
    return {
      ...base,
      x: lastEnded.to[0],
      y: 0,
      z: lastEnded.to[1],
      yaw: lastEnded.endYaw,
      speedYds: 0,
      segmentId: lastEnded.id,
      segmentType: lastEnded.type,
      progress: 1,
    };
  }

  return {
    ...base,
    x: track.startPos[0],
    y: 0,
    z: track.startPos[1],
    yaw: player.baseYaw,
    speedYds: 0,
    segmentId: null,
    segmentType: null,
    progress: 0,
  };
}

/** Sample one player. Much cheaper than the whole play when that is all you need. */
export function evaluatePlayerAtTime(play: PlayDocument, id: string, time: number): PlayerFrame | undefined {
  const player = getCompiledPlay(play).players.find((p) => p.track.id === id);
  return player && evaluatePlayer(player, player.track, time);
}

/** Sample every player's position and facing at time t (seconds on the play timeline). */
export function evaluatePlayAtTime(play: PlayDocument, time: number): PlayFrame {
  const compiled = getCompiledPlay(play);
  const t = Number.isFinite(time) ? time : 0;

  // Always offense, then defense, for stable rendering.
  const players = compiled.players.map((player) => evaluatePlayer(player, player.track, t));

  const phase: PlayPhase = t < play.snapTime ? 'pre-snap' : t >= play.duration ? 'ended' : 'live';
  const firedEvents = compiled.events.filter((event) => event.time <= t);

  return { time: t, phase, snapTime: play.snapTime, duration: play.duration, players, firedEvents };
}
