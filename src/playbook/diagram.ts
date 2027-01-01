import { getCompiledPlay } from '../sim/evaluate';
import { playReads, readName } from '../data/reads';
import { FIELD } from '../sim/units';
import { playUnit, type PlayDocument, type SegmentType, type TeamSide, type Vec2 } from '../types/play';

/**
 * Pure layout helpers for the 2D playbook diagram.
 *
 * The diagram uses field yards as SVG user units. Downfield (+Z) points up
 * on the screen, so svgY = view.maxZ - z. All functions are pure and tested.
 */

export const DIAGRAM_HALF_WIDTH = 28.4;
export const DIAGRAM_MIN_Z = -12;
export const DIAGRAM_MIN_MAX_Z = 40;
export const DIAGRAM_MAX_MAX_Z = 62;

export interface DiagramView {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  height: number;
}

/** View window for a play: full width, from 12 yards behind the LOS to a 5-yard line past the deepest route. */
export function computeDiagramView(play: PlayDocument): DiagramView {
  let deepest = DIAGRAM_MIN_MAX_Z - 5;
  let minZ: number = DIAGRAM_MIN_Z;
  for (const track of [...play.offense, ...play.defense]) {
    deepest = Math.max(deepest, track.startPos[1] + 3);
    minZ = Math.min(minZ, Math.floor(track.startPos[1] - 2));
    for (const segment of track.segments) {
      for (const waypoint of segment.waypoints) deepest = Math.max(deepest, waypoint[1] + 3);
    }
  }
  const snapped = Math.min(DIAGRAM_MAX_MAX_Z, Math.ceil(deepest / 5) * 5);
  const maxZ = Math.max(DIAGRAM_MIN_MAX_Z, snapped);
  const minX = -DIAGRAM_HALF_WIDTH;
  const maxX = DIAGRAM_HALF_WIDTH;
  return { minX, maxX, minZ, maxZ, width: maxX - minX, height: maxZ - minZ };
}

/** Field yards [x, z] -> SVG user units [sx, sy]. */
export function toSvgPoint(view: DiagramView, x: number, z: number): [number, number] {
  return [x - view.minX, view.maxZ - z];
}

/** SVG user units [sx, sy] -> field yards [x, z]. */
export function toFieldPoint(view: DiagramView, sx: number, sy: number): Vec2 {
  return [sx + view.minX, view.maxZ - sy];
}

export interface DiagramSegment {
  playerId: string;
  side: TeamSide;
  segmentId: string;
  type: SegmentType;
  /** Polyline in SVG user units, from the previous segment's end to this segment's end. */
  points: [number, number][];
}

const ROUTE_SAMPLES = 20;

/** Every route segment of every player as an SVG polyline, using the same curves as the 3D scene. */
export function buildDiagramRoutes(play: PlayDocument, view: DiagramView): DiagramSegment[] {
  const out: DiagramSegment[] = [];
  for (const player of getCompiledPlay(play).players) {
    for (const segment of player.segments) {
      if (!segment.curve || segment.lengthYds <= 1e-6) continue;
      const points: [number, number][] = [];
      for (let i = 0; i <= ROUTE_SAMPLES; i += 1) {
        const p = segment.curve.getPointAt(i / ROUTE_SAMPLES);
        points.push(toSvgPoint(view, p.x, p.z));
      }
      out.push({
        playerId: player.track.id,
        side: player.track.side,
        segmentId: segment.id,
        type: segment.type,
        points,
      });
    }
  }
  return out;
}

/** Arrowhead triangle [tip, corner, corner] for the end of a polyline, in SVG user units. */
export function arrowHead(
  points: [number, number][],
  length = 1.7,
  halfWidth = 0.78,
): [number, number][] | null {
  if (points.length < 2) return null;
  const end = points[points.length - 1];
  let tail = points[points.length - 2];
  for (let i = points.length - 2; i >= 0; i -= 1) {
    tail = points[i];
    if (Math.hypot(end[0] - tail[0], end[1] - tail[1]) >= 0.2) break;
  }
  const dx = end[0] - tail[0];
  const dy = end[1] - tail[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uy = dy / len;
  const bx = end[0] - ux * length;
  const by = end[1] - uy * length;
  return [
    [end[0], end[1]],
    [bx - uy * halfWidth, by + ux * halfWidth],
    [bx + uy * halfWidth, by - ux * halfWidth],
  ];
}

export function pointsAttr(points: [number, number][]): string {
  return points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

/**
 * One line per player on the side the play belongs to, for the printed playbook, e.g.
 * "WR1: stem 2.0–2.9s → 6.8 yd · break 2.9–3.5s → 6.0 yd".
 */
export function assignmentLines(play: PlayDocument): string[] {
  const reads = playReads(play);
  return (playUnit(play) === 'defense' ? play.defense : play.offense).map((track) => {
    const steps = track.segments.map((segment) => {
      const last = segment.waypoints[segment.waypoints.length - 1];
      const end = last ? ` → ${last[1].toFixed(1)} yd` : '';
      return `${segment.type} ${segment.startTime.toFixed(1)}–${segment.endTime.toFixed(1)}s${end}`;
    });
    const read = readName(play, reads.indexOf(track.id));
    return `${track.label}${read ? ` (${read})` : ''}: ${steps.length > 0 ? steps.join(' · ') : 'no route'}`;
  });
}

/** Field markings for the diagram, in field yards. */
export function yardLines(view: DiagramView): number[] {
  const lines: number[] = [];
  for (let z = 5; z < view.maxZ; z += 5) lines.push(z);
  return lines;
}

export function yardNumbers(view: DiagramView): { z: number; label: string }[] {
  const numbers: { z: number; label: string }[] = [];
  for (let z = 10; z <= view.maxZ - 4; z += 10) numbers.push({ z, label: String(z) });
  return numbers;
}

export const FIELD_HALF = FIELD.halfWidthYds;
