import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayStore } from '../store/playStore';
import { playUnit } from '../types/play';
import { PRIMARY } from '../ui/controls';
import { GameSim, defaultRole, roleGroups, type GameAim, type GameControl, type GameRoleId, type MoveInput } from './gameSim';
import { GameHud } from './GameHud';
import { GameScene, type GameView } from './GameScene';
import { KickSim, kickKind } from './kickSim';
import { useMouseAim } from './useMouseAim';

/**
 * The "Play" screen: an interactive 3D practice.
 *
 *  - Pick a role: the quarterback, a runner or receiver, any defender, or anyone on a kicking play.
 *  - Aim with the mouse, or let auto aim hold on the primary receiver (keys
 *    1 to 5 pick another). You click to throw either way.
 *  - Auto route: the player runs the route in the play document (the QB drops back,
 *    receivers run their routes). You only aim and press the mouse.
 *  - WASD: you move the player yourself (W A S D). The mouse aims.
 *  - The first click captures the mouse, so aiming never stops at the screen
 *    edge. Esc releases it and pauses the play.
 *  - QB: press the mouse to throw at the receiver under the crosshair.
 *  - Run plays: you start as the ball carrier and get the handoff.
 *  - When a teammate has the ball you see your player from behind. Move with
 *    WASD and click to block the marked defender.
 *  - Option plays: Space hands off or pitches. As the quarterback you make that choice.
 *  - V switches between first and third person. R restarts, and nothing else does.
 *  - Defender: you do the job the play gives you until you move. Click to dive, to go for a
 *    pass in the air, or to get off a block.
 *  - Kicking plays: see KickSim.
 *  - Receiver: the simulated QB throws to you; press the mouse as the ball arrives.
 */

const VIEW_KEY = 'gridiron-studio:view';

function loadView(): GameView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'third' ? 'third' : 'first';
  } catch {
    return 'first';
  }
}

export function GameMode() {
  const play = usePlayStore((state) => state.play);
  const setScreen = usePlayStore((state) => state.setScreen);
  const [roleChoice, setRoleChoice] = useState<GameRoleId | null>(null);
  const role = roleChoice && roleGroups(play).some((g) => g.roles.some((r) => r.id === roleChoice)) ? roleChoice : defaultRole(play);
  const [control, setControl] = useState<GameControl>('auto');
  const [aimMode, setAimMode] = useState<GameAim>('mouse');
  const [view, setView] = useState(loadView);
  const [runId, setRunId] = useState(0);
  // Somebody can open their own kicking play without a kicker or a returner.
  const unplayable = playUnit(play) === 'special' && !kickKind(play);
  // Mutable holder for the held movement keys; the render loop reads it every frame.
  const keysRef = useRef<MoveInput>({ forward: false, back: false, left: false, right: false });

  const sim = useMemo(
    () => (playUnit(play) === 'special' && kickKind(play) ? new KickSim({ play, role, control }) : new GameSim({ play, role, control })),
    [play, role, control, runId],
  );
  sim.aimMode = aimMode;

  // W A S D (and the arrow keys) move the controlled player. Held keys are read every frame.
  useEffect(() => {
    const keys = keysRef.current;
    keys.forward = false;
    keys.back = false;
    keys.left = false;
    keys.right = false;
    const setKey = (code: string, down: boolean): boolean => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          keys.forward = down;
          return true;
        case 'KeyS':
        case 'ArrowDown':
          keys.back = down;
          return true;
        case 'KeyA':
        case 'ArrowLeft':
          keys.left = down;
          return true;
        case 'KeyD':
        case 'ArrowRight':
          keys.right = down;
          return true;
        default:
          return false;
      }
    };
    const onDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (setKey(event.code, true)) event.preventDefault();
      if (event.code === 'Space' && tag !== 'BUTTON') {
        event.preventDefault();
        simRef.current.give();
      }
      if (event.code === 'KeyV') setView((v) => (v === 'first' ? 'third' : 'first'));
      if (/^Digit[1-5]$/.test(event.code)) simRef.current.pickRead(Number(event.code[5]) - 1);
    };
    const onUp = (event: KeyboardEvent) => {
      setKey(event.code, false);
    };
    const onBlur = () => {
      keys.forward = false;
      keys.back = false;
      keys.left = false;
      keys.right = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const restart = () => setRunId((n) => n + 1);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const simRef = useRef(sim);
  simRef.current = sim;
  const mouse = useMouseAim(surfaceRef, {
    onAim: (dx, dy) => simRef.current.aim(dx, dy),
    onPress: () => simRef.current.press(),
  });
  // The button that started the play keeps the focus, and Space would press it again.
  useEffect(() => {
    if (mouse.active) (document.activeElement as HTMLElement | null)?.blur();
  }, [mouse.active]);
  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Private browsing: the setting lasts until the page closes.
    }
  }, [view]);
  // Changing the player, the control or the run starts a new sim; R does the same.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'KeyR' && !event.repeat && !event.metaKey && !event.ctrlKey) restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (unplayable) {
    return (
      <div className="grid h-full place-items-center bg-plum-950 p-6 text-center" data-screen="game">
        <div className="max-w-sm">
          <h2 className="text-lg font-bold text-plum-100">{play.name} has nobody to kick or return</h2>
          <p className="mt-2 text-sm text-plum-300">
            Playing it needs a kicker and a returner. You can still watch it in the Studio.
          </p>
          <button
            type="button"
            onClick={() => setScreen('studio')}
            className={`${PRIMARY} mx-auto mt-4`}
          >
            Back to Studio
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-plum-950" data-screen="game">
      <div
        ref={surfaceRef}
        className="absolute inset-0 cursor-crosshair"
        onContextMenu={(event) => event.preventDefault()}
      >
        <GameScene sim={sim} keysRef={keysRef} paused={!mouse.active} view={view} />
      </div>

      <GameHud
        sim={sim}
        play={play}
        role={role}
        control={control}
        aimMode={aimMode}
        view={view}
        onView={setView}
        onRole={setRoleChoice}
        onControl={setControl}
        onAimMode={setAimMode}
        mouse={mouse}
        onRestart={() => {
          restart();
          mouse.capture();
        }}
        onExit={() => setScreen('studio')}
      />
    </div>
  );
}
