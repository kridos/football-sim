import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { usePlayStore } from '../store/playStore';
import type { PlayDocument } from '../types/play';
import {
  GAME_ROLE_LABELS,
  GameSim,
  feedbackRows,
  getAvailableRoles,
  type GameControl,
  type GameRoleId,
  type MoveInput,
  type RowGrade,
} from './gameSim';
import { CAMERA_MODES, GameScene, type CameraMode } from './GameScene';

/**
 * The "Play" screen: an interactive 3D practice.
 *
 *  - Pick a role: QB, or a receiver (RB / TE / WR1 / WR2 / WR3).
 *  - Auto: the player runs the route in the play document (the QB drops back,
 *    receivers run their routes). You only aim and press the mouse.
 *  - WASD: you move the player yourself (W A S D). The mouse aims.
 *  - QB: press the mouse to throw at the receiver under the crosshair.
 *  - Receiver: the simulated QB throws to you; press the mouse as the ball arrives.
 */

const CHIP =
  'flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold ring-1 transition active:scale-95';
const CHIP_IDLE = 'bg-slate-900/80 text-slate-300 ring-white/10 hover:bg-slate-800 hover:text-white';

function useSimVersion(sim: GameSim): number {
  return useSyncExternalStore(sim.subscribe, sim.getVersion, sim.getVersion);
}

const GRADE_STYLE: Record<RowGrade, string> = {
  good: 'text-emerald-300',
  ok: 'text-amber-300',
  bad: 'text-rose-300',
  none: 'text-slate-500',
};

export function GameMode() {
  const play = usePlayStore((state) => state.play);
  const setScreen = usePlayStore((state) => state.setScreen);
  const roles = useMemo(() => getAvailableRoles(play), [play]);
  const [roleChoice, setRoleChoice] = useState<GameRoleId>('qb');
  const role = roles.includes(roleChoice) ? roleChoice : roles[0];
  const [control, setControl] = useState<GameControl>('auto');
  const [cameraMode, setCameraMode] = useState<CameraMode>('first');
  const [runId, setRunId] = useState(0);
  // Mutable holder for the held movement keys; the render loop reads it every frame.
  const keysRef = useRef<MoveInput>({ forward: false, back: false, left: false, right: false });

  const sim = useMemo(() => new GameSim({ play, role, control }), [play, role, control, runId]);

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

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    sim.aim(event.movementX, event.movementY);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.pointerType && event.pointerType !== 'mouse')) return;
    sim.press();
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950" data-screen="game">
      <div
        className="absolute inset-0 cursor-crosshair"
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onContextMenu={(event) => event.preventDefault()}
      >
        <GameScene sim={sim} cameraMode={cameraMode} keysRef={keysRef} />
      </div>

      <GameHud
        sim={sim}
        play={play}
        role={role}
        roles={roles}
        control={control}
        cameraMode={cameraMode}
        onRole={setRoleChoice}
        onControl={setControl}
        onCamera={setCameraMode}
        onRestart={() => setRunId((n) => n + 1)}
        onExit={() => setScreen('studio')}
      />
    </div>
  );
}

interface GameHudProps {
  sim: GameSim;
  play: PlayDocument;
  role: GameRoleId;
  roles: GameRoleId[];
  control: GameControl;
  cameraMode: CameraMode;
  onRole: (role: GameRoleId) => void;
  onControl: (control: GameControl) => void;
  onCamera: (mode: CameraMode) => void;
  onRestart: () => void;
  onExit: () => void;
}

function GameHud({ sim, play, role, roles, control, cameraMode, onRole, onControl, onCamera, onRestart, onExit }: GameHudProps) {
  useSimVersion(sim);
  const snap = sim.getSnapshot();
  const { phase, result, ball } = snap;
  const isReceiver = role !== 'qb';
  const showCrosshair = cameraMode === 'first' && phase !== 'result';

  let status = '';
  if (phase === 'pre-snap') {
    status = 'Pre-snap — the ball is about to be snapped.';
  } else if (phase === 'live' && ball.state === 'held') {
    if (isReceiver) {
      status =
        control === 'wasd'
          ? 'W A S D to get open · Press the mouse as the ball arrives.'
          : 'Run your route · Press the mouse as the ball arrives.';
    } else {
      status = `Click to throw at ${snap.targetLabel ?? 'the open field'} · Mouse to aim${control === 'wasd' ? ' · W A S D to move' : ''}`;
    }
  } else if (phase === 'live' && ball.state === 'air') {
    status = isReceiver ? 'Ball in the air — press the mouse as it arrives!' : 'Ball in the air…';
  }

  const rows = result ? feedbackRows(result, role) : [];
  const good = result ? result.kind === 'complete' : false;

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* Top bar */}
      <div className="pointer-events-auto absolute inset-x-0 top-0 flex flex-wrap items-center gap-2 bg-gradient-to-b from-slate-950/95 via-slate-950/70 to-transparent px-3 pb-6 pt-2">
        <button type="button" onClick={onExit} className={`${CHIP} ${CHIP_IDLE}`} title="Back to the 3D studio editor">
          ← Studio
        </button>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-slate-100">{play.name}</div>
          <div className="text-[10px] text-slate-400">
            {play.coverageTag} · Washington Huskies
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Game settings">
          <div className="flex items-center rounded-lg bg-slate-900/80 p-0.5 ring-1 ring-white/10" role="group" aria-label="Camera">
            {CAMERA_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onCamera(mode.id)}
                aria-pressed={cameraMode === mode.id}
                title={`${mode.label} camera`}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  cameraMode === mode.id ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-lg bg-slate-900/80 p-0.5 ring-1 ring-white/10" role="group" aria-label="Control">
            <button
              type="button"
              onClick={() => onControl('auto')}
              aria-pressed={control === 'auto'}
              title="The player runs the route in the play. You only aim and press the mouse."
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                control === 'auto' ? 'bg-emerald-400 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Auto route
            </button>
            <button
              type="button"
              onClick={() => onControl('wasd')}
              aria-pressed={control === 'wasd'}
              title="Move the player yourself with W A S D."
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                control === 'wasd' ? 'bg-emerald-400 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              WASD
            </button>
          </div>

          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
            Play as
            <select
              aria-label="Play as"
              value={role}
              onChange={(event) => onRole(event.target.value as GameRoleId)}
              className="h-7 rounded-lg bg-slate-900/80 px-2 text-[11px] font-semibold text-slate-100 ring-1 ring-white/10 outline-none focus:ring-emerald-400/50"
            >
              {roles.map((id) => (
                <option key={id} value={id}>
                  {GAME_ROLE_LABELS[id]}
                </option>
              ))}
            </select>
          </label>

          <button type="button" onClick={onRestart} className={`${CHIP} ${CHIP_IDLE}`} title="Run the play again">
            Run it again
          </button>
        </div>
      </div>

      {/* Crosshair */}
      {showCrosshair ? (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            data-testid="crosshair"
            className={`grid h-7 w-7 place-items-center rounded-full border-2 transition ${
              snap.targetId ? 'border-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.7)]' : 'border-white/60'
            }`}
          >
            <span className="h-1 w-1 rounded-full bg-white" />
          </div>
          {snap.targetId && snap.targetLabel ? (
            <div
              data-testid="crosshair-label"
              className="absolute left-1/2 top-8 -translate-x-1/2 whitespace-nowrap rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-slate-950"
            >
              {snap.targetLabel}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Catch prompt for the receiver role */}
      {phase === 'live' && isReceiver && ball.state === 'air' ? (
        <div
          className={`absolute left-1/2 top-[58%] -translate-x-1/2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ring-1 transition ${
            snap.catchArmed
              ? 'bg-emerald-400 text-slate-950 ring-emerald-200'
              : 'bg-slate-950/80 text-amber-300 ring-amber-300/40'
          }`}
        >
          {snap.catchArmed ? 'Catch armed — wait for it!' : 'Press the mouse!'}
        </div>
      ) : null}

      {/* Status pill */}
      {status ? (
        <div
          data-testid="game-status"
          className="absolute bottom-4 left-1/2 max-w-[calc(100%-2rem)] -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/80 px-4 py-1.5 text-center text-xs text-slate-100 ring-1 ring-white/10 backdrop-blur"
        >
          {status}
        </div>
      ) : null}

      {/* Post-play feedback card */}
      {result ? (
        <section
          aria-label="Play result"
          className="pointer-events-auto absolute bottom-4 right-4 w-[320px] max-w-[calc(100%-2rem)] rounded-xl border border-slate-700/80 bg-slate-950/95 p-4 shadow-2xl backdrop-blur"
        >
          <div className="flex items-center gap-2">
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-black ${
                good ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-300 ring-1 ring-white/10'
              }`}
              aria-hidden="true"
            >
              {good ? '✓' : '×'}
            </span>
            <h2 className={`text-sm font-bold leading-tight ${good ? 'text-emerald-300' : 'text-slate-100'}`}>
              {result.title}
            </h2>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-slate-400">{result.detail}</p>

          <dl className="mt-3 space-y-2 border-t border-slate-800 pt-3">
            {rows.map((row) => (
              <div key={row.label}>
                <dt className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">{row.label}</dt>
                <dd className={`text-[11px] font-semibold leading-snug ${GRADE_STYLE[row.grade]}`}>{row.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="flex h-8 flex-1 items-center justify-center rounded-lg bg-emerald-400 text-xs font-bold text-slate-950 transition hover:bg-emerald-300 active:scale-95"
            >
              Run it again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="flex h-8 items-center justify-center rounded-lg bg-slate-900 px-3 text-xs font-semibold text-slate-200 ring-1 ring-white/10 transition hover:bg-slate-800 active:scale-95"
            >
              Back to Studio
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
