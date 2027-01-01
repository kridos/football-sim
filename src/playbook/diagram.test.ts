import { describe, expect, it } from 'vitest';
import { SAMPLE_PLAY } from '../data/samplePlay';
import { buildStarterPlay } from '../data/starterPlays';
import {
  DIAGRAM_HALF_WIDTH,
  DIAGRAM_MAX_MAX_Z,
  DIAGRAM_MIN_Z,
  arrowHead,
  assignmentLines,
  buildDiagramRoutes,
  computeDiagramView,
  toFieldPoint,
  toSvgPoint,
  yardLines,
  yardNumbers,
} from './diagram';

describe('diagram view', () => {
  it('uses a 40-yard window for the sample play and fits every start point and waypoint', () => {
    const view = computeDiagramView(SAMPLE_PLAY);
    expect(view.minX).toBe(-DIAGRAM_HALF_WIDTH);
    expect(view.maxX).toBe(DIAGRAM_HALF_WIDTH);
    expect(view.minZ).toBe(DIAGRAM_MIN_Z);
    expect(view.maxZ).toBe(40);
    expect(view.width).toBeCloseTo(56.8, 9);
    expect(view.height).toBe(52);

    for (const track of [...SAMPLE_PLAY.offense, ...SAMPLE_PLAY.defense]) {
      const [sx, sy] = toSvgPoint(view, track.startPos[0], track.startPos[1]);
      expect(sx).toBeGreaterThanOrEqual(0);
      expect(sx).toBeLessThanOrEqual(view.width);
      expect(sy).toBeGreaterThanOrEqual(0);
      expect(sy).toBeLessThanOrEqual(view.height);
      for (const segment of track.segments) {
        for (const [x, z] of segment.waypoints) {
          const [wx, wy] = toSvgPoint(view, x, z);
          expect(wx).toBeGreaterThan(0);
          expect(wx).toBeLessThan(view.width);
          expect(wy).toBeGreaterThan(0);
          expect(wy).toBeLessThan(view.height);
        }
      }
    }
  });

  it('grows to a 5-yard line past the deepest route and is capped', () => {
    const deep = buildStarterPlay('four-verticals', 'Cover 4');
    // Deepest waypoint is z = 32.5, so the view ends at 40 as well.
    expect(computeDiagramView(deep).maxZ).toBe(40);

    const deeper = JSON.parse(JSON.stringify(SAMPLE_PLAY));
    deeper.offense[0].segments[0].waypoints[0] = [0, 44.2];
    expect(computeDiagramView(deeper).maxZ).toBe(50);

    deeper.offense[0].segments[0].waypoints[0] = [0, 120];
    expect(computeDiagramView(deeper).maxZ).toBe(DIAGRAM_MAX_MAX_Z);
  });

  it('maps SVG units back to the same field point, with downfield pointing up', () => {
    const view = computeDiagramView(SAMPLE_PLAY);
    const [sx, sy] = toSvgPoint(view, 10, 20);
    expect(sy).toBe(view.maxZ - 20);
    expect(toFieldPoint(view, sx, sy)).toEqual([10, 20]);
    // A point further downfield is higher on the screen (smaller sy).
    expect(toSvgPoint(view, 0, 30)[1]).toBeLessThan(toSvgPoint(view, 0, 10)[1]);
  });
});

describe('diagram routes', () => {
  it('builds one polyline per route segment, for every player', () => {
    const view = computeDiagramView(SAMPLE_PLAY);
    const routes = buildDiagramRoutes(SAMPLE_PLAY, view);
    const totalSegments = [...SAMPLE_PLAY.offense, ...SAMPLE_PLAY.defense].reduce(
      (n, track) => n + track.segments.length,
      0,
    );
    expect(routes).toHaveLength(totalSegments);
    expect(routes.filter((r) => r.side === 'offense')).toHaveLength(
      SAMPLE_PLAY.offense.reduce((n, t) => n + t.segments.length, 0),
    );
    expect(routes.every((r) => r.points.length === 21)).toBe(true);
    expect(routes.every((r) => r.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))).toBe(true);
  });

  it('a straight segment starts at the start point and ends at its waypoint', () => {
    const view = computeDiagramView(SAMPLE_PLAY);
    const routes = buildDiagramRoutes(SAMPLE_PLAY, view);
    // WR1 first segment: from (20, -0.8) to (20.3, 6.8), straight.
    const wr1 = routes.find((r) => r.playerId === 'wr1' && r.segmentId === 'wr1-s1')!;
    const start = toSvgPoint(view, 20, -0.8);
    const end = toSvgPoint(view, 20.3, 6.8);
    expect(wr1.points[0][0]).toBeCloseTo(start[0], 4);
    expect(wr1.points[0][1]).toBeCloseTo(start[1], 4);
    expect(wr1.points[20][0]).toBeCloseTo(end[0], 4);
    expect(wr1.points[20][1]).toBeCloseTo(end[1], 4);
    expect(wr1.type).toBe('stem');
    expect(wr1.side).toBe('offense');

    // The next WR1 segment starts where the first one ended (chained).
    const next = routes.find((r) => r.playerId === 'wr1' && r.segmentId === 'wr1-s2')!;
    expect(next.points[0][0]).toBeCloseTo(wr1.points[20][0], 4);
    expect(next.points[0][1]).toBeCloseTo(wr1.points[20][1], 4);
  });

  it('reflects edited waypoints on the next build', () => {
    const edited = JSON.parse(JSON.stringify(SAMPLE_PLAY));
    edited.offense.find((t: { id: string }) => t.id === 'wr1').segments[0].waypoints = [[10, 12]];
    const view = computeDiagramView(edited);
    const route = buildDiagramRoutes(edited, view).find((r) => r.playerId === 'wr1' && r.segmentId === 'wr1-s1')!;
    const end = toSvgPoint(view, 10, 12);
    expect(route.points[20][0]).toBeCloseTo(end[0], 4);
    expect(route.points[20][1]).toBeCloseTo(end[1], 4);
  });
});

describe('arrowHead', () => {
  it('points along the last leg of the polyline', () => {
    const arrow = arrowHead([[0, 10], [0, 0]], 2, 1)!;
    expect(arrow[0]).toEqual([0, 0]); // tip at the end
    expect(arrow[1][1]).toBeCloseTo(2, 9);
    expect(arrow[2][1]).toBeCloseTo(2, 9);
    expect(Math.abs(arrow[1][0])).toBeCloseTo(1, 9);
    expect(Math.abs(arrow[2][0])).toBeCloseTo(1, 9);
    expect(arrow[1][0]).toBe(-arrow[2][0]);
  });

  it('returns null for a single point or a zero-length line', () => {
    expect(arrowHead([[0, 0]])).toBeNull();
    expect(arrowHead([[1, 1], [1, 1]])).toBeNull();
  });
});

describe('field markings and assignments', () => {
  it('lists yard lines and numbers inside the view', () => {
    const view = computeDiagramView(SAMPLE_PLAY);
    expect(yardLines(view)).toEqual([5, 10, 15, 20, 25, 30, 35]);
    expect(yardNumbers(view)).toEqual([
      { z: 10, label: '10' },
      { z: 20, label: '20' },
      { z: 30, label: '30' },
    ]);
  });

  it('writes one assignment line per offensive player', () => {
    const lines = assignmentLines(SAMPLE_PLAY);
    expect(lines).toHaveLength(11);
    expect(lines[0]).toContain('QB:');
    expect(lines[0]).toContain('dropback 2.0–3.5s');
    expect(lines[0]).toContain('-8.5 yd');
    const wr1 = lines.find((line) => line.startsWith('WR1 (2nd read):'))!;
    expect(wr1).toContain('stem 2.0–2.9s');
    expect(wr1).toContain('→ 6.8 yd');
    expect(wr1.split(' · ')).toHaveLength(3);
  });
});
