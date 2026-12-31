import { useEffect } from 'react';
import { savePlayToStorage } from './data/playIO';
import { HUSKIES_GOLD, HUSKIES_GOLD_BRIGHT, HUSKIES_PURPLE } from './data/teams';
import { GameMode } from './game/GameMode';
import { LearnScreen } from './learn/LearnScreen';
import { PlaybookScreen } from './playbook/PlaybookScreen';
import { Scene } from './scene/Scene';
import { playbackClock } from './store/playbackClock';
import { usePlayStore, type AppScreen } from './store/playStore';
import { EditBar } from './ui/EditBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { NoticeToast } from './ui/NoticeToast';
import { PlayToolbar } from './ui/PlayToolbar';
import { TimelineDrawer } from './ui/TimelineDrawer';

const SCREENS: { id: AppScreen; label: string; title: string }[] = [
  { id: 'studio', label: 'Studio', title: '3D studio editor with route handles on the field' },
  { id: 'playbook', label: 'Playbook', title: '2D dot diagram editor, playbook list and printable pages' },
  { id: 'learn', label: 'Learn', title: 'See what each type of play is and when teams use it' },
  { id: 'game', label: 'Play', title: 'Interactive practice: drop back, aim and throw, or run a route and catch' },
];

export default function App() {
  const play = usePlayStore((state) => state.play);
  const screen = usePlayStore((state) => state.screen);
  const setScreen = usePlayStore((state) => state.setScreen);
  const togglePlay = usePlayStore((state) => state.togglePlay);
  const libraryOpen = usePlayStore((state) => state.libraryOpen);
  const editMode = usePlayStore((state) => state.editMode);

  // Space toggles play/pause on the Studio and Playbook screens, except while typing in a form field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (usePlayStore.getState().screen === 'game') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      // Also stops a focused button from firing its own click on Space.
      event.preventDefault();
      togglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay]);

  // Playback loop. It runs for the whole app (not inside the 3D canvas), so the
  // playhead also moves on the Playbook screen, where the 3D scene is not mounted.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = Math.min((now - last) / 1000, 0.1);
      last = now;
      const state = usePlayStore.getState();
      if (state.isPlaying && state.screen !== 'game') {
        let next = playbackClock.getTime() + delta * state.speed;
        if (next >= state.play.duration) {
          if (state.loop && state.play.duration > 0) {
            next %= state.play.duration;
          } else {
            next = state.play.duration;
            state.setPlaying(false);
          }
        }
        playbackClock.setTime(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Auto-save: every play change (waypoint, flip, duplicate, library load, import) goes to this browser.
  useEffect(() => {
    savePlayToStorage(play);
  }, [play]);

  if (screen === 'game') return <GameMode />;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-800/80 bg-slate-950/90 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div
            className="grid h-8 w-8 place-items-center rounded-md text-xs font-black tracking-tight text-white ring-1 ring-white/20"
            style={{ backgroundColor: HUSKIES_PURPLE }}
          >
            GS
          </div>
          <div className="leading-tight">
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-400/90">
              Gridiron Studio
            </div>
            <h1 className="text-sm font-semibold text-slate-100">{play.name}</h1>
          </div>
        </div>

        {/* Screen switch */}
        <nav
          aria-label="Screens"
          className="flex items-center rounded-lg bg-slate-900 p-0.5 ring-1 ring-white/10"
        >
          {SCREENS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              aria-current={screen === item.id ? 'page' : undefined}
              title={item.title}
              className={`rounded-md px-3 py-1 text-[11px] font-semibold transition ${
                screen === item.id ? 'bg-emerald-400 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
            <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-emerald-300 ring-1 ring-emerald-400/30">
              {play.coverageTag}
            </span>
            <span className="rounded-full bg-slate-900 px-2.5 py-1 text-slate-300 ring-1 ring-white/10">
              Snap {play.snapTime.toFixed(2)}s
            </span>
            <span className="rounded-full bg-slate-900 px-2.5 py-1 text-slate-300 ring-1 ring-white/10">
              {play.offense.length}v{play.defense.length}
            </span>
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-1 text-slate-300 ring-1 ring-white/10 md:inline-flex">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: HUSKIES_PURPLE, boxShadow: `0 0 0 1px ${HUSKIES_GOLD_BRIGHT}` }}
              />{' '}
              Huskies
              <span className="ml-1.5 h-2 w-2 rounded-full" style={{ backgroundColor: HUSKIES_GOLD }} /> Defense
            </span>
            <span
              title="Changes save to this browser automatically"
              className="hidden items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-1 text-slate-400 ring-1 ring-white/10 lg:inline-flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Auto-save
            </span>
          </div>
          <PlayToolbar />
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        {screen === 'studio' ? (
          <>
            <Scene />
            {libraryOpen ? <LibraryPanel /> : null}
            {editMode ? <EditBar /> : null}
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/70 px-3 py-1 text-[11px] text-slate-300 ring-1 ring-white/10 backdrop-blur">
              {editMode
                ? 'Drag a ring to move a waypoint · Drag turf to orbit · Scroll to zoom'
                : 'Drag to orbit · Scroll to zoom · Right-drag to pan'}
            </div>
          </>
        ) : screen === 'learn' ? (
          <LearnScreen />
        ) : (
          <PlaybookScreen />
        )}
        <NoticeToast />
      </main>

      {/* On the Playbook screen the timeline is shorter, so the diagram gets more room. */}
      {screen === 'learn' ? null : <TimelineDrawer compact={screen === 'playbook'} />}
    </div>
  );
}
