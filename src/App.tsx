import { useEffect } from 'react';
import { savePlayToStorage } from './data/playIO';
import { GameMode } from './game/GameMode';
import { LearnScreen } from './learn/LearnScreen';
import { PlaybookScreen } from './playbook/PlaybookScreen';
import { Scene } from './scene/Scene';
import { playbackClock } from './store/playbackClock';
import { usePlayStore, type AppScreen } from './store/playStore';
import { PRIMARY, QUIET } from './ui/controls';
import { EditBar } from './ui/EditBar';
import { HelpButton } from './ui/HelpDialog';
import { LibraryPanel } from './ui/LibraryPanel';
import { NoticeToast } from './ui/NoticeToast';
import { PlayToolbar } from './ui/PlayToolbar';
import { TimelineDrawer } from './ui/TimelineDrawer';
import { countVisit } from './visits';

const SCREENS: { id: AppScreen; label: string; title: string }[] = [
  { id: 'studio', label: 'Studio', title: 'Watch the play in 3D and move the routes' },
  { id: 'playbook', label: 'Playbook', title: 'Your saved plays, drawn from above and ready to print' },
  { id: 'learn', label: 'Play guide', title: 'What each play is, what it beats and what goes with it' },
];

export default function App() {
  const play = usePlayStore((state) => state.play);
  const screen = usePlayStore((state) => state.screen);
  const setScreen = usePlayStore((state) => state.setScreen);
  const togglePlay = usePlayStore((state) => state.togglePlay);
  const libraryOpen = usePlayStore((state) => state.libraryOpen);
  const editMode = usePlayStore((state) => state.editMode);

  useEffect(() => {
    countVisit('/', false);
    if (screen !== 'studio') countVisit(screen === 'game' ? 'play-it' : screen);
  }, [screen]);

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
    <div className="flex h-full w-full flex-col overflow-hidden bg-plum-950 text-plum-100">
      <header className="flex items-center gap-2 px-4 py-2">
        <div className="mr-4 hidden whitespace-nowrap font-display text-xl font-bold text-white sm:block">Chalk & Turf</div>
        <nav aria-label="Screens" className="flex min-w-0 items-center gap-1">
          {SCREENS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              aria-current={screen === item.id ? 'page' : undefined}
              title={item.title}
              className={`h-10 whitespace-nowrap rounded-md px-3 text-[15px] font-semibold transition-colors ${
                screen === item.id ? 'bg-plum-50 text-plum-950' : 'text-plum-200 hover:bg-plum-800 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <HelpButton topic={screen} className={QUIET} />
          {screen !== 'learn' ? (
            <button type="button" onClick={() => setScreen('game')} className={PRIMARY}>
              Play it
            </button>
          ) : null}
        </div>
      </header>
      {screen === 'learn' ? null : <PlayToolbar />}

      <main className="relative min-h-0 flex-1">
        {screen === 'studio' ? (
          <>
            <Scene />
            {editMode ? <EditBar /> : null}
            {libraryOpen ? null : (
              <div className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-plum-950/80 px-3 py-1.5 text-[13px] text-plum-100 sm:block">
                {editMode ? 'Drag a ring to move a route. Drag the grass to look around.' : 'Drag to look around. Scroll to zoom.'}
              </div>
            )}
          </>
        ) : screen === 'learn' ? (
          <LearnScreen />
        ) : (
          <PlaybookScreen />
        )}
        {libraryOpen ? <LibraryPanel /> : null}
        <NoticeToast />
      </main>

      {/* On the Playbook screen the timeline is shorter, so the diagram gets more room. */}
      {screen === 'learn' ? null : <TimelineDrawer compact={screen === 'playbook'} />}
    </div>
  );
}
