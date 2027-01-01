import { useMemo, useRef } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { HUSKIES_DARK, HUSKIES_GOLD, HUSKIES_GOLD_BRIGHT, HUSKIES_PURPLE } from '../data/teams';
import { READ_COLORS, READ_COLORS_PAPER, playReads, readColor } from '../data/reads';
import { evaluateWithContact } from '../sim/contact';
import { FIELD } from '../sim/units';
import type { PlayDocument, TeamSide, Vec2 } from '../types/play';
import {
  arrowHead,
  buildDiagramRoutes,
  computeDiagramView,
  pointsAttr,
  toSvgPoint,
  yardLines,
  yardNumbers,
} from './diagram';

/**
 * Top-down playbook diagram, drawn as SVG in field yards.
 *
 *  - Dots are the 22 players at their alignment positions (purple = offense,
 *    gold = defense), with jersey numbers and position labels.
 *  - Routes use the same compiled curves as the 3D scene and end in arrowheads.
 *    Defense routes and pre-snap motion are dashed.
 *  - Receivers in the read order get the color and number of their read.
 *  - interactive: click a dot to select a player, click a route segment to
 *    highlight it, drag a ring to move a waypoint.
 *  - liveTime: small markers show where every player is at that play time.
 *  - side: leave the other team out.
 *  - theme 'paper' is the ink-friendly version used on printed playbook pages.
 */

export type DiagramTheme = 'turf' | 'paper';

const THEME = {
  turf: {
    apron: '#0b2a1c',
    turfA: '#1b6238',
    turfB: '#1f7042',
    backA: '#124329',
    backB: '#15492d',
    line: 'rgba(248,250,252,0.5)',
    hash: 'rgba(248,250,252,0.45)',
    sideline: 'rgba(248,250,252,0.9)',
    number: 'rgba(248,250,252,0.45)',
    los: '#fbbf24',
    losText: '#fde68a',
    readColors: READ_COLORS,
    offenseLine: '#f5f3ff',
    defenseLine: '#fde68a',
    motionLine: '#d8b4fe',
    selectedLine: '#fde047',
    label: '#f8fafc',
    labelOutline: '#052e16',
    handleFill: '#ffffff',
    handleStroke: HUSKIES_PURPLE,
    handleSelected: '#fde047',
    selectionRing: '#fde047',
    ghostStroke: '#f8fafc',
    offenseDot: HUSKIES_PURPLE,
    offenseDotStroke: HUSKIES_GOLD_BRIGHT,
    offenseInk: '#ffffff',
    defenseDot: HUSKIES_GOLD,
    defenseDotStroke: HUSKIES_DARK,
    defenseInk: '#1e1b3a',
    offenseOpacity: 0.96,
    defenseOpacity: 0.6,
  },
  paper: {
    apron: '#ffffff',
    turfA: '#eef6ef',
    turfB: '#ffffff',
    backA: '#dfeee4',
    backB: '#e9f4ec',
    line: '#94a3b8',
    hash: '#cbd5e1',
    sideline: '#334155',
    number: '#64748b',
    los: '#b45309',
    losText: '#b45309',
    readColors: READ_COLORS_PAPER,
    offenseLine: HUSKIES_PURPLE,
    defenseLine: '#a16207',
    motionLine: '#7c3aed',
    selectedLine: '#b45309',
    label: '#0f172a',
    labelOutline: '#ffffff',
    handleFill: '#ffffff',
    handleStroke: HUSKIES_PURPLE,
    handleSelected: '#f59e0b',
    selectionRing: '#b45309',
    ghostStroke: '#0f172a',
    offenseDot: HUSKIES_PURPLE,
    offenseDotStroke: HUSKIES_GOLD_BRIGHT,
    offenseInk: '#ffffff',
    defenseDot: HUSKIES_GOLD,
    defenseDotStroke: HUSKIES_DARK,
    defenseInk: '#1e1b3a',
    offenseOpacity: 1,
    defenseOpacity: 0.8,
  },
} as const;

export interface PlayDiagramSvgProps {
  play: PlayDocument;
  theme?: DiagramTheme;
  /** Selected player: route is thicker and waypoint rings are shown (interactive only). */
  selectedPlayerId?: string | null;
  selectedSegment?: { playerId: string; segmentId: string } | null;
  interactive?: boolean;
  onSelectPlayer?: (playerId: string) => void;
  onSelectSegment?: (playerId: string, segmentId: string) => void;
  onMoveWaypoint?: (playerId: string, segmentId: string, index: number, point: Vec2) => void;
  /** Playhead time for live player markers. Null / undefined hides them. */
  liveTime?: number | null;
  showLabels?: boolean;
  /** Draw only this team, as on a playbook page. */
  side?: TeamSide;
  title?: string;
  className?: string;
  style?: CSSProperties;
}

interface DragState {
  pointerId: number;
  playerId: string;
  segmentId: string;
  index: number;
}

const HALF = FIELD.halfWidthYds;

/**
 * Linemen keep their jersey numbers but get no text label: their dots sit about
 * 1.8 yards apart at the line of scrimmage, so labels would overlap. The printed
 * assignments list names every player.
 */
const QUIET_LABELS = new Set(['lt', 'lg', 'c', 'rg', 'rt', 'de1', 'dt1', 'dt2', 'de2']);

export function PlayDiagramSvg({
  play: whole,
  side,
  theme = 'turf',
  selectedPlayerId = null,
  selectedSegment = null,
  interactive = false,
  onSelectPlayer,
  onSelectSegment,
  onMoveWaypoint,
  liveTime = null,
  showLabels = true,
  title,
  className,
  style,
}: PlayDiagramSvgProps) {
  const palette = THEME[theme];
  const play = useMemo(
    () => (side ? { ...whole, [side === 'offense' ? 'defense' : 'offense']: [] } : whole),
    [whole, side],
  );
  const view = useMemo(() => computeDiagramView(play), [play]);
  const clipId = `diagram-clip-${view.width}-${view.height}-${theme}`;
  const routes = useMemo(() => buildDiagramRoutes(play, view), [play, view]);
  const reads = playReads(play);
  const tracks = useMemo(() => [...play.offense, ...play.defense], [play.offense, play.defense]);
  const selectedTrack = selectedPlayerId ? tracks.find((t) => t.id === selectedPlayerId) ?? null : null;
  const ghosts = useMemo(
    () => (liveTime === null ? null : evaluateWithContact(whole, liveTime).players.filter((p) => !side || p.side === side)),
    [whole, side, liveTime],
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const toField = (clientX: number, clientY: number): Vec2 | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const mapped = point.matrixTransform(matrix.inverse());
    return [mapped.x + view.minX, view.maxZ - mapped.y];
  };

  const beginDrag = (event: ReactPointerEvent<SVGCircleElement>, playerId: string, segmentId: string, index: number) => {
    if (event.button !== 0 || !onMoveWaypoint) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, playerId, segmentId, index };
    onSelectPlayer?.(playerId);
    onSelectSegment?.(playerId, segmentId);
  };

  const moveDrag = (event: ReactPointerEvent<SVGCircleElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = toField(event.clientX, event.clientY);
    if (point) onMoveWaypoint?.(drag.playerId, drag.segmentId, drag.index, point);
  };

  const endDrag = (event: ReactPointerEvent<SVGCircleElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const left = toSvgPoint(view, -HALF, 0)[0];
  const right = toSvgPoint(view, HALF, 0)[0];
  const bands: { key: string; z: number; fill: string }[] = [];
  const firstBand = Math.floor(view.minZ / 5) * 5;
  for (let z = firstBand, i = 0; z < view.maxZ; z += 5, i += 1) {
    const behind = z + 5 <= 0;
    const even = Math.abs(Math.round(z / 5)) % 2 === 0;
    bands.push({ key: `band-${z}`, z, fill: behind ? (even ? palette.backA : palette.backB) : even ? palette.turfA : palette.turfB });
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${view.width} ${view.height}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif', ...style }}
      role="img"
      aria-label={title ?? `Play diagram: ${play.name}`}
      data-testid={interactive ? 'play-diagram' : undefined}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={view.width} height={view.height} rx={1.2} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {/* Apron and mowing stripes */}
        <rect x={0} y={0} width={view.width} height={view.height} fill={palette.apron} />
        {bands.map((band) => (
          <rect
            key={band.key}
            x={left}
            y={view.maxZ - (band.z + 5)}
            width={right - left}
            height={5}
            fill={band.fill}
          />
        ))}

        {/* Yard lines and numbers */}
        {yardLines(view).map((z) => {
          const y = view.maxZ - z;
          return <line key={`yard-${z}`} x1={left} x2={right} y1={y} y2={y} stroke={palette.line} strokeWidth={0.14} />;
        })}
        {yardNumbers(view).map(({ z, label }) => {
          const y = view.maxZ - z;
          return (
            <g key={`num-${z}`} fill={palette.number} fontSize={2.3} fontWeight={800} textAnchor="middle">
              <text x={24.2} y={y} dominantBaseline="central">{label}</text>
              <text x={-24.2} y={y} dominantBaseline="central">{label}</text>
            </g>
          );
        })}

        {/* Hash marks */}
        {[-FIELD.hashFromCenterYds, FIELD.hashFromCenterYds].map((hx) => {
          const x = toSvgPoint(view, hx, 0)[0];
          const ticks: number[] = [];
          for (let z = 1; z < view.maxZ; z += 1) if (z % 5 !== 0) ticks.push(z);
          return ticks.map((z) => {
            const y = view.maxZ - z;
            return <line key={`hash-${hx}-${z}`} x1={x} x2={x} y1={y - 0.38} y2={y + 0.38} stroke={palette.hash} strokeWidth={0.12} />;
          });
        })}

        {/* Sidelines and the line of scrimmage */}
        <line x1={left} x2={left} y1={0} y2={view.height} stroke={palette.sideline} strokeWidth={0.3} />
        <line x1={right} x2={right} y1={0} y2={view.height} stroke={palette.sideline} strokeWidth={0.3} />
        <line
          x1={left}
          x2={right}
          y1={view.maxZ}
          y2={view.maxZ}
          stroke={palette.los}
          strokeWidth={0.38}
          strokeDasharray="1.6 1"
        />
        <text
          x={right - 0.8}
          y={view.maxZ + 1.9}
          textAnchor="end"
          fontSize={1.25}
          fontWeight={800}
          fill={palette.losText}
          letterSpacing={0.12}
        >
          LOS
        </text>

        {/* Routes */}
        {routes.map((route) => {
          const isSelectedPlayer = route.playerId === selectedPlayerId;
          const isSelectedSegment =
            selectedSegment?.playerId === route.playerId && selectedSegment.segmentId === route.segmentId;
          const color = isSelectedSegment
            ? palette.selectedLine
            : route.side === 'defense'
              ? palette.defenseLine
              : readColor(reads, route.playerId, palette.readColors) ??
                (route.type === 'motion' ? palette.motionLine : palette.offenseLine);
          const dashed = route.side === 'defense' || route.type === 'motion';
          const width = isSelectedSegment ? 0.6 : isSelectedPlayer ? 0.48 : 0.34;
          const opacity = route.side === 'offense' ? palette.offenseOpacity : palette.defenseOpacity;
          const arrow = arrowHead(route.points);
          const points = pointsAttr(route.points);
          return (
            <g key={`${route.playerId}:${route.segmentId}`} opacity={isSelectedSegment ? 1 : opacity}>
              <polyline
                points={points}
                fill="none"
                stroke={color}
                strokeWidth={width}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={dashed ? '1.1 0.8' : undefined}
              />
              {arrow ? <polygon points={pointsAttr(arrow)} fill={color} /> : null}
              {interactive ? (
                <polyline
                  points={points}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  pointerEvents="stroke"
                  style={{ cursor: 'pointer' }}
                  data-route={`${route.playerId}:${route.segmentId}`}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.stopPropagation();
                    onSelectPlayer?.(route.playerId);
                    onSelectSegment?.(route.playerId, route.segmentId);
                  }}
                />
              ) : null}
            </g>
          );
        })}

        {/* Read number at the end of each route */}
        {reads.map((id, index) => {
          const end = routes.filter((route) => route.playerId === id).at(-1)?.points.at(-1);
          if (!end) return null;
          return (
            <g key={`read-${id}`} data-read={id} style={{ pointerEvents: 'none', userSelect: 'none' }}>
              <circle cx={end[0]} cy={end[1] - 1.5} r={1.15} fill={palette.readColors[index]} />
              <text
                x={end[0]}
                y={end[1] - 1.45}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={1.5}
                fontWeight={900}
                fill={theme === 'paper' ? '#ffffff' : '#0b1020'}
              >
                {index + 1}
              </text>
            </g>
          );
        })}

        {/* Player dots at their alignment positions */}
        {tracks.map((track) => {
          const [cx, cy] = toSvgPoint(view, track.startPos[0], track.startPos[1]);
          const offense = track.side === 'offense';
          const isSelected = track.id === selectedPlayerId;
          const number = track.number ?? null;
          return (
            <g key={track.id}>
              {isSelected ? (
                <circle cx={cx} cy={cy} r={1.75} fill="none" stroke={palette.selectionRing} strokeWidth={0.3} />
              ) : null}
              <circle
                cx={cx}
                cy={cy}
                r={1.08}
                fill={offense ? palette.offenseDot : palette.defenseDot}
                stroke={offense ? palette.offenseDotStroke : palette.defenseDotStroke}
                strokeWidth={0.3}
              />
              {number !== null ? (
                <text
                  x={cx}
                  y={cy + 0.06}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={number >= 10 ? 0.98 : 1.22}
                  fontWeight={900}
                  fill={offense ? palette.offenseInk : palette.defenseInk}
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {number}
                </text>
              ) : null}
              {showLabels && !QUIET_LABELS.has(track.id) ? (
                <text
                  x={cx}
                  y={cy + 2.85}
                  textAnchor="middle"
                  fontSize={1.08}
                  fontWeight={800}
                  fill={palette.label}
                  stroke={palette.labelOutline}
                  strokeWidth={0.36}
                  paintOrder="stroke"
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {track.label}
                </text>
              ) : null}
              {interactive ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={1.9}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  data-dot={track.id}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.stopPropagation();
                    onSelectPlayer?.(track.id);
                  }}
                />
              ) : null}
            </g>
          );
        })}

        {/* Live markers at the playhead time */}
        {ghosts
          ? ghosts.map((player) => {
              const [gx, gy] = toSvgPoint(view, player.x, player.z);
              const offense = player.side === 'offense';
              return (
                <circle
                  key={`ghost-${player.id}`}
                  cx={gx}
                  cy={gy}
                  r={0.8}
                  fill={offense ? palette.offenseDot : palette.defenseDot}
                  stroke={palette.ghostStroke}
                  strokeWidth={0.24}
                  opacity={0.95}
                  style={{ pointerEvents: 'none' }}
                />
              );
            })
          : null}

        {/* Waypoint rings for the selected player */}
        {interactive && selectedTrack
          ? selectedTrack.segments.flatMap((segment) =>
              segment.waypoints.map((waypoint, index) => {
                const [hx, hy] = toSvgPoint(view, waypoint[0], waypoint[1]);
                const isSelectedSegment =
                  selectedSegment?.playerId === selectedTrack.id && selectedSegment.segmentId === segment.id;
                return (
                  <circle
                    key={`${segment.id}:${index}`}
                    cx={hx}
                    cy={hy}
                    r={isSelectedSegment ? 1.1 : 0.92}
                    fill={isSelectedSegment ? palette.handleSelected : palette.handleFill}
                    stroke={palette.handleStroke}
                    strokeWidth={0.34}
                    style={{ cursor: 'grab' }}
                    data-waypoint={`${selectedTrack.id}:${segment.id}:${index}`}
                    onPointerDown={(event) => beginDrag(event, selectedTrack.id, segment.id, index)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  />
                );
              }),
            )
          : null}
      </g>
    </svg>
  );
}
