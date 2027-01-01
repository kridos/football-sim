import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { SNAP_STEP_SECONDS, snapToStep } from '../../sim/timelineOps';
import { clamp } from '../../sim/units';
import { playbackClock } from '../../store/playbackClock';
import { ownSide } from '../../types/play';
import { usePlayStore } from '../../store/playStore';
import { SegmentBlock } from './SegmentBlock';
import { EVENT_COLORS } from './palette';

/** Width of the fixed player-label column, in pixels. */
export const TRACK_LABEL_WIDTH = 148;
const RULER_HEIGHT = 28;
const ROW_HEIGHT = 28;

interface Tick {
  time: number;
  major: boolean;
}

function buildTicks(duration: number, pxPerSec: number): Tick[] {
  const labelStep = pxPerSec >= 200 ? 0.5 : 1;
  const minorStep = labelStep / 5;
  const count = Math.max(0, Math.round(duration / minorStep));
  const ticks: Tick[] = [];
  for (let i = 0; i <= count; i += 1) ticks.push({ time: i * minorStep, major: i % 5 === 0 });
  return ticks;
}

function formatTick(time: number): string {
  return Number.isInteger(time) ? `${time}s` : `${time.toFixed(1)}s`;
}

/**
 * Multi-track timeline: one row per player, one block per move segment.
 *
 * The playhead line and the ruler head are moved every animation frame by
 * writing their `left` style directly, so playback never re-renders React.
 * Playhead time comes from playbackClock, the same clock the 3D loop reads.
 */
export function Timeline({ maxHeightClass = 'max-h-[40vh]' }: { maxHeightClass?: string } = {}) {
  const play = usePlayStore((state) => state.play);
  const pxPerSec = usePlayStore((state) => state.timelineZoom);
  const snapEnabled = usePlayStore((state) => state.snapEnabled);
  const selectedSegment = usePlayStore((state) => state.selectedSegment);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<{ wasPlaying: boolean } | null>(null);

  const duration = Math.max(play.duration, 0.1);
  const laneWidth = Math.max(duration * pxPerSec, 160);
  // A playbook page is about one team.
  const ownOnly = usePlayStore((state) => state.screen === 'playbook');
  const tracks = useMemo(() => (ownOnly ? play[ownSide(play)] : [...play.offense, ...play.defense]), [play, ownOnly]);
  const ticks = useMemo(() => buildTicks(duration, pxPerSec), [duration, pxPerSec]);

  // Latest zoom / duration for the animation loop, so the loop never restarts.
  const viewRef = useRef({ pxPerSec, duration });
  viewRef.current = { pxPerSec, duration };

  useEffect(() => {
    let raf = 0;
    const paint = () => {
      const { pxPerSec: zoom, duration: total } = viewRef.current;
      const x = clamp(playbackClock.getTime(), 0, total) * zoom;
      if (lineRef.current) lineRef.current.style.left = `${TRACK_LABEL_WIDTH + x}px`;
      if (headRef.current) headRef.current.style.left = `${x}px`;

      // Keep the playhead in view while playing and zoomed in.
      const scroller = scrollRef.current;
      if (scroller && !scrubRef.current && usePlayStore.getState().isPlaying) {
        const absX = TRACK_LABEL_WIDTH + x;
        const viewLeft = scroller.scrollLeft;
        const viewRight = viewLeft + scroller.clientWidth;
        if (absX < viewLeft + TRACK_LABEL_WIDTH + 4 || absX > viewRight - 28) {
          scroller.scrollLeft = Math.max(0, absX - TRACK_LABEL_WIDTH - 28);
        }
      }
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, []);

  const seekFromPointer = useCallback((clientX: number, lane: HTMLElement) => {
    const { timelineZoom, snapEnabled: snap, seek } = usePlayStore.getState();
    const rect = lane.getBoundingClientRect();
    let time = clamp((clientX - rect.left) / timelineZoom, 0, viewRef.current.duration);
    if (snap) time = snapToStep(time, SNAP_STEP_SECONDS);
    seek(clamp(time, 0, viewRef.current.duration));
  }, []);

  // Scrub: pause while dragging, then resume if the play was running.
  const beginScrub = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    event.preventDefault();
    const lane = event.currentTarget;
    lane.setPointerCapture(event.pointerId);
    const state = usePlayStore.getState();
    scrubRef.current = { wasPlaying: state.isPlaying };
    state.selectSegment(null);
    if (state.isPlaying) state.setPlaying(false);
    seekFromPointer(event.clientX, lane);
  };

  const moveScrub = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubRef.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    seekFromPointer(event.clientX, event.currentTarget);
  };

  const endScrub = (event: ReactPointerEvent<HTMLDivElement>) => {
    const scrub = scrubRef.current;
    if (!scrub) return;
    scrubRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (scrub.wasPlaying) usePlayStore.getState().setPlaying(true);
  };

  const scrubHandlers = {
    onPointerDown: beginScrub,
    onPointerMove: moveScrub,
    onPointerUp: endScrub,
    onPointerCancel: endScrub,
  };

  return (
    <div
      ref={scrollRef}
      aria-label="Play timeline"
      className={`tl-scroll relative ${maxHeightClass} min-h-[128px] touch-none overflow-auto overscroll-contain rounded-lg border border-plum-800 bg-plum-950/70`}
    >
      <div className="relative select-none" style={{ width: TRACK_LABEL_WIDTH + laneWidth }}>
        {/* Time ruler */}
        <div
          className="sticky top-0 z-40 flex border-b border-plum-800 bg-plum-900"
          style={{ height: RULER_HEIGHT }}
        >
          <div
            className="sticky left-0 z-50 flex shrink-0 items-center gap-1.5 border-r border-plum-800 bg-plum-900 px-2.5 text-xs font-bold text-plum-500"
            style={{ width: TRACK_LABEL_WIDTH }}
          >
            Time
            <span className="ml-auto text-xs font-medium normal-case tracking-normal text-plum-500">
              {snapEnabled ? `snap ${SNAP_STEP_SECONDS}s` : 'free'}
            </span>
          </div>
          <div
            title="Drag to scrub the playhead"
            className="relative shrink-0 cursor-col-resize"
            style={{ width: laneWidth }}
            {...scrubHandlers}
          >
            {ticks.map((tick) => (
              <span
                key={tick.time}
                aria-hidden="true"
                className={`pointer-events-none absolute bottom-0 w-px ${
                  tick.major ? 'h-2.5 bg-plum-500' : 'h-1.5 bg-plum-700'
                }`}
                style={{ left: tick.time * pxPerSec }}
              />
            ))}
            {ticks
              .filter((tick) => tick.major)
              .map((tick) => (
                <span
                  key={`label-${tick.time}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0.5 text-xs font-medium tabular-nums text-plum-400"
                  style={{ left: tick.time * pxPerSec + 3 }}
                >
                  {formatTick(tick.time)}
                </span>
              ))}
            {play.events.map((event) => (
              <span
                key={event.id}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 h-2.5 w-[3px] -translate-x-1/2 rounded-sm"
                style={{ left: event.time * pxPerSec, backgroundColor: EVENT_COLORS[event.type] }}
              />
            ))}
            <div
              ref={headRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 z-10 -ml-[1px] w-[2px] bg-gold-300"
              style={{ left: 0 }}
            />
          </div>
        </div>

        {/* Pre-snap shading and faint event lines, behind the blocks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-0"
          style={{ left: TRACK_LABEL_WIDTH, top: RULER_HEIGHT, width: laneWidth, bottom: 0 }}
        >
          <div
            className="absolute inset-y-0 left-0 bg-amber-400/[0.05]"
            style={{ width: clamp(play.snapTime, 0, duration) * pxPerSec }}
          />
          {play.events.map((event) => (
            <div
              key={event.id}
              className="absolute inset-y-0 w-px"
              style={{
                left: event.time * pxPerSec,
                backgroundColor: EVENT_COLORS[event.type],
                opacity: event.type === 'SNAP' ? 0.6 : 0.35,
              }}
            />
          ))}
        </div>

        {/* Playhead line; the rAF loop above moves it. */}
        <div
          ref={lineRef}
          aria-hidden="true"
          className="pointer-events-none absolute z-20 -ml-[1px] w-[2px] bg-gold-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]"
          style={{ left: TRACK_LABEL_WIDTH, top: 0, bottom: 0 }}
        />

        {/* One row per player */}
        {tracks.map((track) => (
          <div key={track.id} className="flex" style={{ height: ROW_HEIGHT }}>
            <div
              className="sticky left-0 z-30 flex shrink-0 items-center gap-2 border-b border-r border-plum-800/80 bg-plum-950 px-2.5"
              style={{ width: TRACK_LABEL_WIDTH }}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
                style={{ backgroundColor: track.color }}
              />
              <span className="w-8 shrink-0 text-[13px] font-semibold text-plum-100">{track.label}</span>
              <span className="text-xs tabular-nums text-plum-500">{track.number ?? ''}</span>
              <span
                className={`ml-auto text-xs font-semibold ${
                  track.side === 'offense' ? 'text-gold-500/70' : 'text-red-400/70'
                }`}
              >
                {track.side === 'offense' ? 'OFF' : 'DEF'}
              </span>
            </div>
            <div
              className={`relative shrink-0 cursor-col-resize border-b border-plum-800/50 ${
                track.side === 'offense' ? 'bg-plum-900/40' : 'bg-plum-900/75'
              }`}
              style={{
                width: laneWidth,
                height: ROW_HEIGHT,
                backgroundImage: 'linear-gradient(to right, rgba(148,163,184,0.07) 1px, transparent 1px)',
                backgroundSize: `${pxPerSec}px 100%`,
              }}
              {...scrubHandlers}
            >
              {track.segments.map((segment) => (
                <SegmentBlock
                  key={segment.id}
                  playerId={track.id}
                  segment={segment}
                  pxPerSec={pxPerSec}
                  selected={
                    selectedSegment?.playerId === track.id && selectedSegment.segmentId === segment.id
                  }
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
