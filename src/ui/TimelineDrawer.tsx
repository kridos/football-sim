import {
  MAX_TIMELINE_ZOOM,
  MIN_TIMELINE_ZOOM,
  PLAYBACK_SPEEDS,
  usePlayStore,
  usePlaybackTime,
  type PlaybackSpeed,
} from '../store/playStore';
import { Timeline } from './timeline/Timeline';
import { EVENT_COLORS, EVENT_LABELS } from './timeline/palette';

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 translate-x-[1px]" fill="currentColor" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
    </svg>
  );
}

function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
    </svg>
  );
}

function LoopIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-3.5 w-3.5 transition-transform ${open ? '' : 'rotate-180'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 15l6-6 6 6" />
    </svg>
  );
}

/**
 * Bottom timeline drawer. The header holds the transport controls (restart,
 * play/pause, loop, speed, time readout) plus timeline tools (zoom, snap,
 * collapse). The body is the multi-track timeline.
 */
export function TimelineDrawer({ compact = false }: { compact?: boolean }) {
  const play = usePlayStore((state) => state.play);
  const isPlaying = usePlayStore((state) => state.isPlaying);
  const speed = usePlayStore((state) => state.speed);
  const loop = usePlayStore((state) => state.loop);
  const timelineZoom = usePlayStore((state) => state.timelineZoom);
  const snapEnabled = usePlayStore((state) => state.snapEnabled);
  const drawerOpen = usePlayStore((state) => state.drawerOpen);
  const togglePlay = usePlayStore((state) => state.togglePlay);
  const setSpeed = usePlayStore((state) => state.setSpeed);
  const setLoop = usePlayStore((state) => state.setLoop);
  const restart = usePlayStore((state) => state.restart);
  const setTimelineZoom = usePlayStore((state) => state.setTimelineZoom);
  const toggleSnap = usePlayStore((state) => state.toggleSnap);
  const toggleDrawer = usePlayStore((state) => state.toggleDrawer);

  const time = usePlaybackTime();
  const phase = time < play.snapTime ? 'pre-snap' : time >= play.duration ? 'ended' : 'live';
  const phaseStyle =
    phase === 'pre-snap'
      ? 'bg-amber-400/10 text-amber-300 ring-amber-400/30'
      : phase === 'live'
        ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'
        : 'bg-slate-700/40 text-slate-300 ring-slate-500/30';
  const events = [...play.events].sort((a, b) => a.time - b.time);

  return (
    <footer className="border-t border-slate-800 bg-slate-950/95">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        {/* Transport buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={restart}
            title="Restart from 0:00"
            aria-label="Restart play"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-slate-300 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white active:scale-95"
          >
            <RestartIcon />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-300 active:scale-95"
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            onClick={() => setLoop(!loop)}
            aria-pressed={loop}
            title="Loop playback"
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ring-1 transition active:scale-95 ${
              loop
                ? 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/40'
                : 'bg-slate-900 text-slate-400 ring-white/10 hover:text-slate-200'
            }`}
          >
            <LoopIcon />
            Loop
          </button>
        </div>

        {/* Speed */}
        <div
          className="flex items-center rounded-lg bg-slate-900 p-0.5 ring-1 ring-white/10"
          role="group"
          aria-label="Playback speed"
        >
          {PLAYBACK_SPEEDS.map((value: PlaybackSpeed) => (
            <button
              key={value}
              type="button"
              onClick={() => setSpeed(value)}
              aria-pressed={speed === value}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                speed === value ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {value}×
            </button>
          ))}
        </div>

        {/* Time readout and phase */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] tabular-nums text-slate-200">
            {time.toFixed(2)}
            <span className="text-slate-500"> / {play.duration.toFixed(2)} s</span>
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ${phaseStyle}`}
          >
            {phase === 'pre-snap' ? 'Pre-snap' : phase === 'live' ? 'Live' : 'Ended'}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
          {/* Event legend */}
          <div className="hidden items-center gap-2.5 xl:flex" aria-label="Timeline events">
            {events.map((event) => (
              <span
                key={event.id}
                title={`${EVENT_LABELS[event.type]} at ${event.time.toFixed(2)} s`}
                className="flex items-center gap-1 text-[10px] text-slate-400"
              >
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ backgroundColor: EVENT_COLORS[event.type] }}
                />
                {EVENT_LABELS[event.type]}
              </span>
            ))}
          </div>

          {/* Zoom */}
          <div className="flex items-center gap-1" role="group" aria-label="Timeline zoom">
            <button
              type="button"
              onClick={() => setTimelineZoom(timelineZoom / 1.25)}
              disabled={timelineZoom <= MIN_TIMELINE_ZOOM}
              title="Zoom out timeline"
              aria-label="Zoom out timeline"
              className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-sm font-bold text-slate-300 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              −
            </button>
            <span className="w-14 text-center text-[10px] tabular-nums text-slate-400">
              {Math.round(timelineZoom)} px/s
            </span>
            <button
              type="button"
              onClick={() => setTimelineZoom(timelineZoom * 1.25)}
              disabled={timelineZoom >= MAX_TIMELINE_ZOOM}
              title="Zoom in timeline"
              aria-label="Zoom in timeline"
              className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-sm font-bold text-slate-300 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              +
            </button>
          </div>

          {/* Snap */}
          <button
            type="button"
            onClick={toggleSnap}
            aria-pressed={snapEnabled}
            title="Snap segment edits and scrubbing to 0.1 s"
            className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold ring-1 transition active:scale-95 ${
              snapEnabled
                ? 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/40'
                : 'bg-slate-900 text-slate-400 ring-white/10 hover:text-slate-200'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${snapEnabled ? 'bg-emerald-300' : 'bg-slate-600'}`}
            />
            Snap
          </button>

          {/* Drawer toggle */}
          <button
            type="button"
            onClick={toggleDrawer}
            aria-expanded={drawerOpen}
            title={drawerOpen ? 'Hide timeline' : 'Show timeline'}
            className="flex h-7 items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-300 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white active:scale-95"
          >
            <ChevronIcon open={drawerOpen} />
            Timeline
          </button>
        </div>
      </div>

      {drawerOpen ? (
        <div className="border-t border-slate-800/70 px-3 pb-3 pt-2">
          <Timeline maxHeightClass={compact ? 'max-h-[24vh]' : 'max-h-[40vh]'} />
        </div>
      ) : null}
    </footer>
  );
}
