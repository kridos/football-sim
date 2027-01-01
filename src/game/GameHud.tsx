import { useSyncExternalStore } from 'react';
import { READ_NAMES, playReads, readColor } from '../data/reads';
import { playTitle, playUnit, type PlayDocument } from '../types/play';
import { Choice, Key, PRIMARY, SECONDARY, SELECT } from '../ui/controls';
import { HelpButton } from '../ui/HelpDialog';
import type { GameView } from './GameScene';
import { roleGroups, type GameAim, type GameControl, type GameRoleId, type GameSim, type GameSnapshot, type RowGrade } from './gameSim';
import { KickSim } from './kickSim';
import { MAX_SENSITIVITY, MIN_SENSITIVITY, type useMouseAim } from './useMouseAim';

const GRADE_STYLE: Record<RowGrade, string> = {
  good: 'text-green-300',
  ok: 'text-gold-300',
  bad: 'text-rose-300',
  none: 'text-plum-300',
};

const opponent = (play: PlayDocument): string => (playUnit(play) === 'defense' ? play.name.split(' vs ')[1] ?? 'the offense' : play.coverageTag);

interface GameHudProps {
  sim: GameSim | KickSim;
  play: PlayDocument;
  role: GameRoleId;
  control: GameControl;
  aimMode: GameAim;
  view: GameView;
  mouse: ReturnType<typeof useMouseAim>;
  onRole: (role: GameRoleId) => void;
  onControl: (control: GameControl) => void;
  onAimMode: (mode: GameAim) => void;
  onView: (view: GameView) => void;
  onRestart: () => void;
  onExit: () => void;
}

/** What you can do right now: a sentence, and the keys that do something. */
function prompts(sim: GameSim | KickSim, snap: GameSnapshot, play: PlayDocument, auto: boolean, control: GameControl): { text: string; keys: [string, string][] } {
  if (sim instanceof KickSim) return sim.prompt();
  const { phase, ball, option, holderId } = snap;
  const label = (id: string | null | undefined) => snap.players.find((p) => p.id === id)?.label ?? '';
  const you = sim.role;
  const runner = sim.option ? undefined : sim.run?.to;
  const move: [string, string] = ['WASD', 'Move'];
  if (phase === 'result') return { text: '', keys: [] };

  if (sim.side === 'defense') {
    if (phase === 'pre-snap') return { text: sim.jobText, keys: [] };
    if (snap.blocked) return { text: 'You are blocked', keys: [['Click', 'Click fast to get free']] };
    if (ball.state === 'air') return snap.catchArmed ? { text: 'Going for it', keys: [] } : { text: 'Ball in the air', keys: [['Click', 'Go for the ball'], move] };
    if (holderId === 'qb') return { text: sim.jobText, keys: [move, ['Click', 'Dive at the quarterback']] };
    return { text: `${label(holderId)} has the ball`, keys: [['Click', 'Dive at him'], move] };
  }
  if (option) {
    const key = label(option.key);
    if (phase === 'pre-snap') {
      return option.kind === 'rpo'
        ? { text: `Watch ${key}, in the white ring. If he comes up, throw. If he drops back, hand off.`, keys: [] }
        : { text: `Watch ${key}, in the white ring. If he comes at you, pitch. If he stays wide, keep it.`, keys: [] };
    }
    if (option.kind === 'option') return { text: '', keys: [['Space', 'Pitch to the back'], ['WASD', 'Keep it and run']] };
    return {
      text: option.armed ? 'Handing off' : '',
      keys: [['Space', 'Hand off'], ['Click', `Throw to ${snap.targetLabel ?? 'the open field'}`]],
    };
  }
  if (phase === 'pre-snap') return { text: 'Get ready for the snap', keys: [] };

  if (snap.blocking) {
    if (you === 'qb' && holderId === 'qb') return { text: `Handing off to ${label(runner)}`, keys: [] };
    if (snap.blockLocked) return { text: `Blocking ${label(snap.blockId)}`, keys: [['WASD', 'Drive him back']] };
    const text = `Block for ${label(holderId === 'qb' ? runner : holderId) || 'the runner'}`;
    return { text, keys: snap.blockId ? [['Click', `Block ${label(snap.blockId)}`], move] : [move] };
  }
  if (ball.state === 'air') {
    if (you === 'qb') return { text: 'Ball in the air', keys: [] };
    return snap.catchArmed ? { text: 'Hands ready', keys: [] } : { text: 'Ball in the air', keys: [['Click', 'Catch it']] };
  }
  if (holderId === snap.controlledId && (you !== 'qb' || runner || sim.option)) return { text: 'You have the ball', keys: [['WASD', 'Run']] };
  if (runner) return { text: 'Take the handoff', keys: [] };
  if (you !== 'qb') return { text: sim.option ? 'The quarterback is deciding' : 'Get open, then catch the ball', keys: control === 'wasd' ? [move] : [] };
  const reads = playReads(play).length;
  const keys: [string, string][] = [['Click', `Throw to ${snap.targetLabel ?? 'the open field'}`]];
  if (auto && reads > 1) keys.push([`1–${reads}`, 'Change receiver']);
  if (control === 'wasd') keys.push(move);
  return { text: '', keys };
}

export function GameHud(props: GameHudProps) {
  const { sim, play, control, aimMode, view, mouse } = props;
  useSyncExternalStore(sim.subscribe, sim.getVersion, sim.getVersion);
  const snap = sim.getSnapshot();
  const { phase, result, ball } = snap;
  const auto = aimMode === 'auto';
  const canThrow = sim instanceof KickSim ? false : sim.side === 'offense' && !sim.run && (ball.state === 'air' || snap.holderId === 'qb');
  const reads = playReads(play);
  const readIndex = snap.targetId ? reads.indexOf(snap.targetId) : -1;
  const targetColor = (snap.targetId && readColor(reads, snap.targetId)) || '#f2c14e';
  const { text, keys } = prompts(sim, snap, play, auto, control);

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <header className="absolute inset-x-0 top-0 flex items-center gap-3 p-3">
        <div className="rounded-md bg-plum-950/80 px-3 py-2">
          <div className="font-display text-lg font-bold leading-none text-white">{playTitle(play)}</div>
          {sim instanceof KickSim ? null : (
            <div className="mt-1 text-[13px] leading-none text-plum-200">against {opponent(play)}</div>
          )}
        </div>
        {mouse.active && phase !== 'result' ? (
          <div className="ml-auto hidden items-center gap-4 rounded-md bg-plum-950/80 px-3 py-2 text-[13px] text-plum-100 md:flex">
            <span className="flex items-center gap-2">
              <Key>V</Key> {view === 'first' ? 'Third person' : 'First person'}
            </span>
            <span className="flex items-center gap-2">
              <Key>R</Key> Restart
            </span>
            <span className="flex items-center gap-2">
              <Key>Esc</Key> Menu
            </span>
          </div>
        ) : null}
      </header>

      {phase === 'live' && canThrow ? (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            data-testid="crosshair"
            className="grid h-7 w-7 place-items-center rounded-full border-2 border-white/60"
            style={snap.targetId ? { borderColor: targetColor, boxShadow: `0 0 12px ${targetColor}` } : undefined}
          >
            <span className="h-1 w-1 rounded-full bg-white" />
          </div>
          {snap.targetId && snap.targetLabel ? (
            <div
              data-testid="crosshair-label"
              className="absolute left-1/2 top-9 -translate-x-1/2 whitespace-nowrap rounded px-2 py-0.5 text-[13px] font-bold text-plum-950"
              style={{ backgroundColor: targetColor }}
            >
              {snap.targetLabel}
              {readIndex >= 0 ? `, ${READ_NAMES[readIndex]}` : ''}
            </div>
          ) : null}
        </div>
      ) : null}

      {snap.meter && mouse.active ? (
        <>
        <span className="absolute left-1/2 top-1/2 h-16 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded bg-white/80" />
        <div
          role="meter"
          aria-label="Kick power"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(snap.meter.value * 100)}
          className="absolute bottom-24 left-1/2 w-80 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-md bg-plum-950/85 p-3"
        >
          <div className="relative h-6 rounded bg-plum-700">
            <span
              className="absolute inset-y-0 bg-gold-400"
              style={{ left: `${snap.meter.sweet[0] * 100}%`, width: `${(snap.meter.sweet[1] - snap.meter.sweet[0]) * 100}%` }}
            />
            <span className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded bg-white" style={{ left: `${snap.meter.value * 100}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[13px] text-plum-200">
            <span>Soft</span>
            <span>Hard</span>
          </div>
        </div>
        </>
      ) : null}

      {mouse.active && (text || keys.length > 0) ? (
        <div
          data-testid="game-status"
          className="absolute bottom-6 left-1/2 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-md bg-plum-950/85 px-4 py-2.5 text-base font-semibold text-white"
        >
          {text ? <span>{text}</span> : null}
          {keys.map(([key, action]) => (
            <span key={key} className="flex items-center gap-2">
              <Key>{key}</Key> {action}
            </span>
          ))}
        </div>
      ) : null}

      {!mouse.active ? <Menu {...props} phase={phase} /> : null}

      {result ? (
        <section
          aria-label="Play result"
          className={`pointer-events-auto absolute right-4 w-[340px] max-w-[calc(100%-2rem)] rounded-md bg-plum-950/95 p-4 ${mouse.active ? 'bottom-6' : 'top-4 hidden lg:block'}`}
        >
          <h2 className={`text-2xl font-bold leading-tight ${result.good ? 'text-green-300' : 'text-white'}`}>{result.title}</h2>
          <p className="mt-1 text-sm leading-snug text-plum-200">{result.detail}</p>
          <dl className="mt-3 space-y-2 border-t border-plum-700 pt-3">
            {result.rows.map((row) => (
              <div key={row.label}>
                <dt className="text-[13px] text-plum-300">{row.label}</dt>
                <dd className={`text-sm font-semibold leading-snug ${GRADE_STYLE[row.grade]}`}>{row.value}</dd>
              </div>
            ))}
          </dl>
          {mouse.active ? (
            <div className="mt-4 flex gap-5 text-sm font-semibold text-white">
              <span className="flex items-center gap-2">
                <Key>R</Key> Run it again
              </span>
              <span className="flex items-center gap-2">
                <Key>V</Key> Change view
              </span>
              <span className="flex items-center gap-2">
                <Key>Esc</Key> Menu
              </span>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** Shown before the first click and whenever the play is paused. All the settings live here. */
function Menu({ sim, play, role, control, aimMode, view, mouse, phase, onRole, onControl, onAimMode, onView, onRestart, onExit }: GameHudProps & { phase: string }) {
  const label = (id?: string) => play.offense.find((t) => t.id === id)?.label ?? '';
  const goal = sim instanceof KickSim
    ? sim.goal
    : sim.side === 'defense'
    ? `${sim.jobText}, then go to the ball.${sim.jobText.startsWith('Rush') ? '' : ' A white ring shows where.'}`
    : sim.option
    ? role === 'qb'
      ? sim.option.kind === 'rpo'
        ? 'You decide: hand it off or throw.'
        : 'You decide: pitch it or keep it.'
      : 'The quarterback decides after the snap whether you get the ball.'
    : sim.run
      ? sim.run.to === role
        ? 'You get the ball. Run with it.'
        : `${label(sim.run.to)} gets the ball. Block for him.`
      : role === 'qb'
        ? 'Drop back, find the open receiver and throw.'
        : 'Run your route, then click as the ball arrives.';
  const row = 'grid grid-cols-[7.5rem_1fr] items-center gap-3 text-sm text-plum-200';

  return (
    <div className="tl-scroll pointer-events-none absolute inset-0 grid place-items-center overflow-y-auto bg-plum-950/50 p-4">
      <section aria-label="Play menu" className="pointer-events-auto w-[460px] max-w-full rounded-lg bg-plum-950 p-5 shadow-2xl">
        <h2 className="text-3xl font-bold leading-none text-white">{phase === 'pre-snap' ? sim instanceof KickSim ? play.name : `${playTitle(play)} against ${opponent(play)}` : phase === 'result' ? 'Play over' : 'Paused'}</h2>
        <p className="mt-2 text-base text-plum-100">{goal}</p>

        <button type="button" onClick={phase === 'result' ? onRestart : mouse.capture} className={`${PRIMARY} mt-4 h-12 w-full text-base`}>
          {phase === 'pre-snap' ? 'Start the play' : phase === 'result' ? 'Run it again' : 'Keep playing'}
        </button>

        <div className="mt-5 space-y-2">
          <label className={row}>
            Play as
            <select className={SELECT} value={role} onChange={(event) => onRole(event.target.value as GameRoleId)}>
              {roleGroups(play).map(({ title, roles }) => (
                <optgroup key={title} label={title}>
                  {roles.map(({ id, label: name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className={row}>
            Camera
            <Choice label="Camera" value={view} onChange={onView} options={[['first', 'First person'], ['third', 'Third person']]} />
          </div>
          <div className={row}>
            Aim
            <Choice label="Aim" value={aimMode} onChange={onAimMode} options={[['mouse', 'With the mouse'], ['auto', 'Automatic']]} />
          </div>
          <div className={row}>
            Movement
            <Choice label="Movement" value={control} onChange={onControl} options={[['auto', sim instanceof KickSim || sim.side === 'defense' ? 'Help until I move' : 'Follow the route'], ['wasd', 'WASD keys']]} />
          </div>
          <label className={row}>
            Mouse speed
            <span className="flex items-center gap-3">
              <input
                type="range"
                min={MIN_SENSITIVITY}
                max={MAX_SENSITIVITY}
                step={0.05}
                value={mouse.sensitivity}
                onChange={(event) => mouse.setSensitivity(Number(event.target.value))}
                className="min-w-0 flex-1 accent-gold-400"
              />
              <span className="w-12 text-right font-semibold tabular-nums text-white">{mouse.sensitivity.toFixed(2)}×</span>
            </span>
          </label>
        </div>
        <p className="mt-3 text-[13px] leading-snug text-plum-300">
          Starting hides your cursor so you can look around. Press Esc to get it back. Changing the player or the movement restarts the
          play.
        </p>
        <div className="mt-4 flex gap-2">
          {phase === 'live' ? (
            <button type="button" onClick={onRestart} className={`${SECONDARY} flex-1`}>
              Restart the play
            </button>
          ) : null}
          <HelpButton topic="game" label="How to play" className={`${SECONDARY} flex-1`} />
          <button type="button" onClick={onExit} className={`${SECONDARY} flex-1`}>
            Back to Studio
          </button>
        </div>
      </section>
    </div>
  );
}
