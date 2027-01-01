import { isEligibleReceiver, playReads } from '../data/reads';
import { ballPositionAt, solveLeadPass } from '../sim/ballistics';
import { FieldSim, OPEN_ROOM, RUSH_SPEED, choosePass, exchangeSeconds, optionPlan, runPlan, topSpeed, type ContactPlayerFrame, type Job, type OptionPlan, type RunPlan } from '../sim/contact';
import { evaluatePlayerAtTime, type PlayerFrame } from '../sim/evaluate';
import { FIELD, GRAVITY, clamp, mToYd, ydToM } from '../sim/units';
import { ballOnYard, playUnit, type PlayDocument, type TeamSide, type Vec3 } from '../types/play';
import { Lunge, MOVE_BOUNDS, steer, type Steered } from './steer';

/**
 * Interactive game simulation: play as the quarterback, a runner, a receiver or any defender.
 * Kicking plays have their own, see KickSim.
 *
 * The offense runs the routes in the play document. The controlled player can
 * either follow the same routes (control = 'auto') or be moved with WASD
 * (control = 'wasd'). Blockers and defenders react to all of it, including
 * where you go and throw: see FieldSim. On a run play the quarterback hands
 * the ball to the runner. After a handoff or a catch the play goes on until
 * the man with the ball is tackled. If that is not you, you block for him.
 *
 * Ball physics run in meters; the snapshot reports the ball in field yards
 * so the renderer can draw it in the same units as the field.
 * As a defender you have the job the play gives you until you press a key or click.
 * A click dives at the man with the ball, plays a pass in the air, or works you off a block.
 *
 * This module has no React or Three.js scene dependencies and is unit tested.
 */

export type GamePhase = 'pre-snap' | 'live' | 'result';
export type GameControl = 'auto' | 'wasd';
/** 'mouse': you aim. 'auto': the view turns to the receiver to throw to. You click to throw in both. */
export type GameAim = 'mouse' | 'auto';
/** The id of the player you control. */
export type GameRoleId = string;
export const RECEIVER_ROLES: GameRoleId[] = ['rb', 'te', 'wr1', 'wr2', 'wr3'];
export type GameOutcomeKind =
  | 'complete'
  | 'run'
  | 'incomplete'
  | 'defended'
  | 'interception'
  | 'dropped'
  | 'sack'
  | 'out-of-bounds';

export type TimingGrade = 'early' | 'on-time' | 'late' | 'none';

export const GAME = {
  /** Seconds of pre-snap before the ball is snapped. */
  preSnapLead: 1.5,
  /** Duration of the camera move from behind the QB to the first-person view. */
  snapMoveSeconds: 0.4,
  eyeHeightM: 1.9,
  releaseHeightM: 1.55,
  catchHeightM: 1.35,
  catchMinHeightM: 0.15,
  catchMaxHeightM: 2.6,
  passSpeedMps: 24,
  qbSpeedYds: 5.2,
  receiverSpeedYds: 7.0,
  carrierSpeedYds: 7.6,
  catchRadiusYds: 1.25,
  defendRadiusYds: 1.4,
  pickRadiusYds: 0.6,
  /** How long a catch press stays armed (seconds). */
  catchArmSeconds: 0.65,
  /** Same scale on both axes, so a diagonal mouse move is a diagonal on screen. */
  aimYawPerPx: 0.0022,
  aimPitchPerPx: 0.0022,
  aimPitchMin: -0.75,
  aimPitchMax: 0.55,
  /** Receivers within this angle of the aim direction are targeted. */
  targetAngleRad: 0.16,
  /** Auto aim: how fast the view turns. */
  autoTurnPerSecond: 7,
  /** Longest a run can last after the drawn play is over. */
  runSeconds: 15,
  maxStepSeconds: 0.25,
  moveBounds: MOVE_BOUNDS,
  /** Free throws (no receiver under the reticle) land where the reticle meets the turf, within these limits. */
  freeThrowMinYds: 4,
  freeThrowMaxYds: 50,
  /** How long past the planned throw the simulated quarterback waits for somebody to get open. */
  waitForOpenSeconds: 1,
  trailMax: 40,
} as const;

export interface MoveInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
}
export const NO_MOVE: MoveInput = Object.freeze({ forward: false, back: false, left: false, right: false });

export interface GameConfig {
  play: PlayDocument;
  role: GameRoleId;
  control: GameControl;
  aimMode?: GameAim;
  /** On an option play: the defender you read attacks. Random when left out. */
  attacks?: boolean;
}

export interface GameBallState {
  state: 'held' | 'air' | 'dead';
  /** Ball center in field yards: x, z on the turf plane and y above the turf. */
  x: number;
  yYds: number;
  z: number;
  /** Recent ball positions in meters (oldest first) for the flight trail. */
  trailM: Vec3[];
}

/** What the result card shows. */
export interface PlayResult {
  title: string;
  detail: string;
  /** It went your team's way. */
  good: boolean;
  rows: FeedbackRow[];
}

export interface GameResult extends PlayResult {
  kind: GameOutcomeKind;
  receiverLabel: string | null;
  defenderLabel: string | null;
  targetLabel: string | null;
  yardsGained: number;
  /** Play time of the throw (null when the ball was never thrown). */
  releaseTime: number | null;
  plantTime: number | null;
  windowStart: number | null;
  windowEnd: number | null;
  timingGrade: TimingGrade;
  /** QB role: seconds from the dropback plant to the throw (+ = after the plant). Receiver role: seconds from the press to the catch. */
  timingDelta: number | null;
  pressDelta: number | null;
  pressed: boolean;
  /** Distance from the receiver to the nearest defender at the catch point. */
  separationYds: number | null;
  /** Horizontal ball-to-receiver miss at arrival. */
  leadMissYds: number | null;
  touchdown: boolean;
  /** Yards run after a catch. Null when nobody caught the ball. */
  yardsAfterCatch: number | null;
  /** Option plays, as the quarterback: did you read the defender correctly? */
  read: { right: boolean; text: string } | null;
}

/** A ring on the grass: your assignment, or where the ball comes down. */
export interface Marker {
  x: number;
  z: number;
}

export interface GameSnapshot<R extends PlayResult = PlayResult> {
  time: number;
  snapTime: number;
  phase: GamePhase;
  players: ContactPlayerFrame[];
  controlledId: string;
  /** Who has the ball, or null while it is in the air. */
  holderId: string | null;
  /** You are blocking for the man with the ball. The camera is behind you then. */
  blocking: boolean;
  /** The defender you are blocking, or could block with a click. */
  blockId: string | null;
  /** You have him: he is not getting past. */
  blockLocked: boolean;
  /** You are the quarterback on an option and still have the choice. */
  option: { kind: OptionPlan['kind']; key: string; armed: boolean } | null;
  role: GameRoleId;
  ball: GameBallState;
  aimYaw: number;
  aimPitch: number;
  /** Receiver under the reticle (QB role) or the locked target (ball in air). */
  targetId: string | null;
  targetLabel: string | null;
  catchArmed: boolean;
  marker: Marker | null;
  /** You are a defender stuck on a block. */
  blocked: boolean;
  /** Kicker only: the power bar, 0 to 1, and the part of it to hit. */
  meter: { value: number; sweet: readonly [number, number] } | null;
  result: R | null;
}

export type RowGrade = 'good' | 'ok' | 'bad' | 'none';
export interface FeedbackRow {
  label: string;
  value: string;
  grade: RowGrade;
}

/** Roles a player can pick for this play: QB plus the eligible receivers that exist. */
export function getAvailableRoles(play: PlayDocument): GameRoleId[] {
  const roles: GameRoleId[] = [];
  if (play.offense.some((t) => t.id === 'qb')) roles.push('qb');
  for (const id of RECEIVER_ROLES) if (play.offense.some((t) => t.id === id)) roles.push(id);
  return roles.length > 0 ? roles : ['qb'];
}

/** Everybody you can play as, by team. Your side of the play comes first. */
export function roleGroups(play: PlayDocument): { title: string; roles: { id: GameRoleId; label: string }[] }[] {
  const unit = playUnit(play);
  const pick = (title: string, tracks: PlayDocument['offense']) => ({ title, roles: tracks.map(({ id, label }) => ({ id, label: roleName(label) })) });
  if (unit === 'special') return [pick('Kicking team', play.offense), pick('Return team', play.defense)];
  const ids = getAvailableRoles(play);
  const groups = [pick('Offense', play.offense.filter((t) => ids.includes(t.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))), pick('Defense', play.defense)];
  return unit === 'defense' ? groups.reverse() : groups;
}

const ROLE_NAMES: Record<string, string> = {
  QB: 'Quarterback', RB: 'Running back', TE: 'Tight end', WR: 'Receiver', DE: 'Defensive end', DT: 'Defensive tackle', LB: 'Linebacker', CB: 'Cornerback',
  FS: 'Free safety', SS: 'Strong safety', K: 'Kicker', P: 'Punter', KR: 'Kick returner', PR: 'Punt returner', G: 'Gunner', H: 'Holder',
  LS: 'Long snapper', PP: 'Personal protector', R: 'Rusher', E: 'Edge rusher', L: 'Coverage', V: 'Gunner blocker', F: 'Front line', U: 'Second line', PB: 'Last blocker',
};

/** "LB1" becomes "Linebacker (LB1)". */
function roleName(label: string): string {
  const name = ROLE_NAMES[label] ?? ROLE_NAMES[label.replace(/\d+$/, '')];
  return name ? `${name} (${label})` : label;
}

/**
 * The role to start with: the kicker on a kicking play, a linebacker on a defense call, the ball
 * carrier on a run, otherwise the quarterback, who also decides on options.
 */
export function defaultRole(play: PlayDocument): GameRoleId {
  const unit = playUnit(play);
  if (unit === 'special') return (play.offense.find((t) => t.id === 'k' || t.id === 'p') ?? play.offense[0]).id;
  if (unit === 'defense' && play.defense.length > 0) return (play.defense.find((t) => t.id === 'lb1') ?? play.defense[0]).id;
  const roles = getAvailableRoles(play);
  return (!optionPlan(play) && roles.find((id) => id === runPlan(play)?.to)) || roles[0];
}

function eventTime(play: PlayDocument, type: string): number | null {
  const event = play.events.find((e) => e.type === type);
  return event ? event.time : null;
}

function signed(seconds: number, digits = 2): string {
  const sign = seconds >= 0 ? '+' : '−';
  return `${sign}${Math.abs(seconds).toFixed(digits)}`;
}

/** Feedback card rows: timing, separation and lead accuracy. */
export function feedbackRows(result: GameResult, role: GameRoleId): FeedbackRow[] {
  const rows: FeedbackRow[] = [];
  if (result.read) rows.push({ label: 'Your read', value: result.read.text, grade: result.read.right ? 'good' : 'bad' });

  if (result.kind === 'run') {
    const y = result.yardsGained;
    rows.push({ label: 'Ball carrier', value: result.receiverLabel ?? '—', grade: 'none' });
    rows.push({ label: 'Gain', value: `${y} yd`, grade: y >= 4 ? 'good' : y > 0 ? 'ok' : 'bad' });
    rows.push({ label: 'Tackled by', value: result.defenderLabel ?? 'Nobody', grade: result.defenderLabel ? 'none' : 'good' });
    return rows;
  }

  if (role === 'qb') {
    if (result.releaseTime === null || result.timingDelta === null) {
      rows.push({ label: 'Throw timing', value: 'No throw', grade: 'none' });
    } else {
      const delta = ` (${signed(result.timingDelta)} s vs dropback plant)`;
      if (result.timingGrade === 'on-time') rows.push({ label: 'Throw timing', value: `On time${delta}`, grade: 'good' });
      else if (result.timingGrade === 'early') rows.push({ label: 'Throw timing', value: `Early${delta}`, grade: 'bad' });
      else rows.push({ label: 'Throw timing', value: `Late${delta}`, grade: 'bad' });
    }
  } else {
    const arrived = result.kind === 'complete' || result.kind === 'dropped';
    if (!arrived) {
      rows.push({ label: 'Catch timing', value: 'The ball did not reach you cleanly', grade: 'none' });
    } else if (!result.pressed) {
      rows.push({ label: 'Catch timing', value: 'No press', grade: 'bad' });
    } else {
      const d = result.pressDelta ?? 0;
      rows.push({
        label: 'Catch timing',
        value: `${result.timingGrade === 'on-time' ? 'Good' : 'Too early'} · pressed ${d.toFixed(2)} s before the catch`,
        grade: result.timingGrade === 'on-time' ? 'good' : 'bad',
      });
    }
  }

  if (result.separationYds === null) {
    rows.push({ label: 'Separation', value: '—', grade: 'none' });
  } else {
    const s = result.separationYds;
    const word = s >= 2 ? 'Open' : s >= GAME.defendRadiusYds ? 'Tight' : 'Covered';
    rows.push({
      label: 'Separation',
      value: `${word} · ${s.toFixed(1)} yd from the nearest defender`,
      grade: s >= 2 ? 'good' : s >= GAME.defendRadiusYds ? 'ok' : 'bad',
    });
  }

  if (result.leadMissYds === null) {
    rows.push({ label: 'Lead accuracy', value: '—', grade: 'none' });
  } else {
    const m = result.leadMissYds;
    const word = m <= 0.6 ? 'On target' : m <= 1.5 ? 'Close' : 'Off target';
    rows.push({
      label: 'Lead accuracy',
      value: `${word} · ${m.toFixed(1)} yd from the receiver`,
      grade: m <= 0.6 ? 'good' : m <= 1.5 ? 'ok' : 'bad',
    });
  }

  if (result.yardsAfterCatch !== null) {
    const y = result.yardsAfterCatch;
    rows.push({ label: 'After the catch', value: `${signed(y, 0)} yd`, grade: y >= 4 ? 'good' : 'ok' });
    rows.push({ label: 'Tackled by', value: result.defenderLabel ?? 'Nobody', grade: result.defenderLabel ? 'none' : 'good' });
  }
  return rows;
}

interface CatchInfo {
  receiver?: PlayerFrame | null;
  defender?: PlayerFrame | null;
  separationYds?: number | null;
  leadMissYds?: number | null;
  targetId?: string | null;
}

export class GameSim {
  readonly play: PlayDocument;
  readonly role: GameRoleId;
  readonly control: GameControl;
  readonly controlledId: string;
  readonly side: TeamSide;
  /** Can change during a play. */
  aimMode: GameAim;

  private readonly snapTime: number;
  private readonly plantTime: number | null;
  private readonly windowStart: number | null;
  private readonly windowEnd: number | null;
  private readonly aiReleaseTime: number;
  private readonly endTime: number;
  /** The handoff on a run play. Null when the play is a pass. */
  readonly run: RunPlan | null;
  /** The choice on an RPO or an option run. */
  readonly option: OptionPlan | null;
  private readonly attacks: boolean | undefined;
  /** You asked for the handoff. It happens when the back gets there. */
  private giveArmed = false;
  private exchange = 0;
  /** The quarterback kept the ball and runs. */
  private keep = false;
  private field: FieldSim;
  private holderId = 'qb';
  private handoffAt = 0;

  private time = 0;
  private phase: GamePhase = 'pre-snap';
  private aimYaw = 0;
  private aimPitch = -0.05;
  /** Manual movement override for the controlled player (WASD only). */
  private ctrl: Steered | null = null;
  private lunge = new Lunge();
  private players: ContactPlayerFrame[] = [];
  private ballState: 'held' | 'air' | 'dead' = 'held';
  private ballPosM: Vec3 = [0, 0, 0];
  private release: { origin: Vec3; vel: Vec3; time: number; targetId: string | null } | null = null;
  private trailM: Vec3[] = [];
  private targetId: string | null = null;
  /** Auto aim: receiver picked with a number key. */
  private pickedId: string | null = null;
  /** Set once a pass is caught: how the catch went, and where. */
  private caught: { info: CatchInfo; time: number; z: number } | null = null;
  private blockId: string | null = null;
  private catchArmedUntil = -1;
  private catchPressTime: number | null = null;
  private result: GameResult | null = null;
  private snapshotState: GameSnapshot<GameResult>;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(config: GameConfig) {
    this.play = config.play;
    const roles = getAvailableRoles(config.play);
    this.side = config.play.defense.some((t) => t.id === config.role) ? 'defense' : 'offense';
    this.role = this.defending || roles.includes(config.role) ? config.role : roles[0];
    this.control = config.control;
    this.aimMode = config.aimMode ?? 'mouse';
    this.controlledId = this.role;
    this.snapTime = config.play.snapTime;
    this.plantTime = eventTime(config.play, 'DROP_PLANT');
    this.windowStart = eventTime(config.play, 'THROW_WINDOW_START');
    this.windowEnd = eventTime(config.play, 'THROW_WINDOW_END');
    const release = eventTime(config.play, 'PASS_RELEASE');
    this.aiReleaseTime = release ?? (this.plantTime !== null ? this.plantTime + 0.5 : this.snapTime + 1.5);
    this.run = runPlan(config.play);
    this.option = optionPlan(config.play);
    this.attacks = config.attacks;
    this.field = new FieldSim(config.play);
    this.endTime = Math.max(config.play.duration, this.snapTime + 1.0);
    this.trailM = [];
    this.snapshotState = {
      time: 0,
      snapTime: this.snapTime,
      phase: 'pre-snap',
      players: [],
      controlledId: this.controlledId,
      holderId: 'qb',
      blocking: false,
      blockId: null,
      blockLocked: false,
      option: null,
      role: this.role,
      ball: { state: 'held', x: 0, yYds: 0, z: 0, trailM: [] },
      aimYaw: 0,
      aimPitch: 0,
      targetId: null,
      targetLabel: null,
      catchArmed: false,
      marker: null,
      blocked: false,
      meter: null,
      result: null,
    };
    this.reset();
  }

  reset(): void {
    this.time = Math.max(0, this.snapTime - GAME.preSnapLead);
    this.field = new FieldSim(this.play, this.option ? this.attacks ?? Math.random() < 0.5 : undefined);
    this.giveArmed = false;
    this.keep = false;
    this.handoffAt = 0;
    this.holderId = 'qb';
    while (this.field.time < this.time - 1e-9) this.stepField(Math.min(1 / 30, this.time - this.field.time));
    this.phase = 'pre-snap';
    this.lunge = new Lunge();
    // Defenders look back at the offense.
    this.aimYaw = this.defending ? Math.PI : 0;
    this.aimPitch = -0.05;
    this.ctrl = null;
    this.ballState = 'held';
    this.release = null;
    this.trailM = [];
    this.targetId = null;
    this.pickedId = null;
    this.caught = null;
    this.blockId = null;
    this.catchArmedUntil = -1;
    this.catchPressTime = null;
    this.result = null;
    this.refresh();
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  private get defending(): boolean {
    return this.side === 'defense';
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  getSnapshot = (): GameSnapshot<GameResult> => this.snapshotState;

  /**
   * Mouse movement in pixels turns the view (aim) and pitches it up or down.
   * Moving the mouse right turns the view to the right: facing +Z, screen-right
   * is -X, so a rightward move lowers the yaw (yaw 0 = straight downfield).
   */
  aim(dxPx: number, dyPx: number): void {
    if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return;
    // Auto aim turns the view for you: the whole play as QB, once the ball is thrown as a receiver.
    if (this.aimMode === 'auto' && !this.blocking && (this.defending || this.role === 'qb' || this.ballState === 'air')) return;
    // No limit: you can look all the way around. Wrapped to -PI..PI.
    const yaw = this.aimYaw - dxPx * GAME.aimYawPerPx;
    this.aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    this.aimPitch = clamp(this.aimPitch - dyPx * GAME.aimPitchPerPx, GAME.aimPitchMin, GAME.aimPitchMax);
    this.snapshotState = this.buildSnapshot();
  }

  /** Auto aim: stay on this receiver (0 = first read) for the rest of the play. */
  pickRead(index: number): void {
    const id = playReads(this.play)[index];
    if (id && this.aimMode === 'auto' && this.role === 'qb' && this.ballState === 'held') this.pickedId = id;
  }

  /** Somebody else has (or is about to get) the ball, so your job is to block for him. */
  private get blocking(): boolean {
    if (this.defending || this.phase === 'pre-snap' || this.ballState !== 'held') return false;
    const { run, option } = this;
    // On an option nobody knows yet who runs, and the pitch man stays ready for the ball.
    if (option && this.holderId === 'qb' && (this.role === 'qb' || (!this.keep && this.controlledId === option.run.to))) return false;
    const carrier = run && this.holderId === 'qb' && this.time <= run.start + 1 ? run.to : this.holderId;
    return carrier !== this.controlledId && (carrier !== 'qb' || !!run);
  }

  /** You may leave the drawn route: you have the ball, or you are free to block. */
  private get canTakeOver(): boolean {
    if (this.phase !== 'live') return false;
    if (this.defending) return true;
    if (this.ballState !== 'held') return false;
    return this.holderId !== 'qb' || (this.keep && this.role === 'qb') || (this.blocking && this.role !== 'qb');
  }

  /** Option plays, as the quarterback: hand the ball off or pitch it. */
  give(): void {
    if (!this.choosing) return;
    this.giveArmed = true;
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  /** You are the quarterback on an option and can still give the ball to the back. */
  private get choosing(): boolean {
    const { option } = this;
    if (!option || this.role !== 'qb' || this.phase !== 'live' || this.ballState !== 'held' || this.holderId !== 'qb') return false;
    if (option.kind === 'rpo') return this.time < option.run.start + 0.9;
    return this.canPitch(option);
  }

  /** A pitch goes sideways or backward, never forward. */
  private canPitch(option: OptionPlan): boolean {
    const qb = this.field.bodies.get('qb');
    const back = this.field.bodies.get(option.run.to);
    return !!qb && !!back && back.z <= qb.z + 0.5 && Math.hypot(qb.x - back.x, qb.z - back.z) < 12;
  }

  private takeOver(): void {
    const body = this.field.bodies.get(this.controlledId);
    if (!this.ctrl && body) this.ctrl = { x: body.x, z: body.z, vx: 0, vz: 0 };
  }

  /** Primary mouse button: throw as the QB, arm a catch as a receiver, block when a teammate has the ball, or make a play on defense. */
  press(): void {
    if (this.defending) {
      this.defend();
      return;
    }
    if (this.blocking) {
      if (!this.canTakeOver || !this.blockId) return;
      this.takeOver();
      this.field.grabbed = this.blockId;
      this.bump();
      return;
    }
    // On an option run the click pitches. On other runs there is nothing to throw or catch.
    if (this.option?.kind === 'option') this.give();
    if (this.phase !== 'live' || this.run || this.caught || this.holderId !== 'qb') return;
    if (this.role === 'qb') {
      if (this.ballState === 'held') this.throwBall('user');
      return;
    }
    this.catchPressTime = this.time;
    this.catchArmedUntil = this.time + GAME.catchArmSeconds;
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  /** A defender's click: get off a block, go for the ball in the air, or dive at the man who has it. */
  private defend(): void {
    if (this.phase !== 'live') return;
    this.takeOver();
    if (this.field.bodies.get(this.controlledId)?.foe) this.field.breakBlock(this.controlledId);
    else if (this.ballState === 'air') {
      this.catchPressTime = this.time;
      this.catchArmedUntil = this.time + GAME.catchArmSeconds;
    } else this.lunge.start(this.time);
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  step(dt: number, move: MoveInput = NO_MOVE): void {
    if (this.phase === 'result') return;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, GAME.maxStepSeconds);
    if (step <= 0) return;
    this.time += step;

    if (this.phase === 'pre-snap' && this.time >= this.snapTime) {
      this.phase = 'live';
      const start = evaluatePlayerAtTime(this.play, this.controlledId, this.snapTime);
      if (this.control === 'wasd' && this.ctrl === null && start) {
        this.ctrl = { x: start.x, z: start.z, vx: 0, vz: 0 };
      }
      this.bump();
    }

    if (this.phase === 'live') {
      // Even on auto route, the movement keys take over once somebody is running with the ball.
      if (this.canTakeOver && (move.forward || move.back || move.left || move.right)) this.takeOver();
      if (this.ctrl) this.moveControlled(step, move);
      if (this.option && this.holderId === 'qb') this.runOption(this.option);
      else if (this.run) this.handOff(this.run);
      else if (this.role !== 'qb' && this.ballState === 'held' && this.holderId === 'qb' && this.time >= this.aiReleaseTime) {
        this.refresh();
        if (this.defending) this.throwToOpen();
        else this.throwBall('ai');
      }
    }

    for (let left = step; left > 1e-9; left -= 1 / 30) this.stepField(Math.min(left, 1 / 30));
    this.refresh();
    if (this.phase === 'live') this.checkCarrier();
    this.updateBlock();

    if (this.phase === 'live' && this.ballState === 'held' && this.role === 'qb' && !this.run && this.holderId === 'qb') {
      const target = this.aimMode === 'auto' ? this.autoTarget() : this.findAimTarget();
      if (target !== this.targetId) {
        this.targetId = target;
        this.bump();
      }
    }

    if (this.ballState === 'air') this.updateBall();
    if (this.aimMode === 'auto' && this.phase === 'live') this.turnToTarget(step);

    if (this.catchArmedUntil >= 0 && this.catchArmedUntil < this.time - 1e-9) {
      this.catchArmedUntil = -1;
      this.bump();
    }

    if (this.phase === 'live' && this.ballState === 'held' && this.time >= this.endTime + (this.running ? GAME.runSeconds : 0)) {
      this.finish(this.caught ? 'complete' : this.running ? 'run' : 'sack', {
        receiver: this.running ? this.players.find((p) => p.id === this.holderId) : null,
      });
    }

    this.snapshotState = this.buildSnapshot();
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private bump(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  /** A run play, or a pass that turned into one. */
  private get running(): boolean {
    return !!this.run || !!this.caught || this.holderId !== 'qb';
  }

  /** What the defender being read does. If that is you, and you left the plan, it is what you really did. */
  private keyAttacks({ kind, key, run }: OptionPlan): boolean {
    const { ctrl } = this;
    if (!ctrl || key !== this.controlledId) return this.field.attacks;
    const qb = this.field.bodies.get('qb')!;
    const back = this.field.bodies.get(run.to)!;
    if (kind === 'rpo') return ctrl.z < 3;
    return Math.hypot(ctrl.x - qb.x, ctrl.z - qb.z) < Math.hypot(ctrl.x - back.x, ctrl.z - back.z);
  }

  /** The simulated quarterback throws to the first open read. With nobody open he holds the ball a little longer. */
  private throwToOpen(): void {
    const best = choosePass(this.play, this.field, this.time);
    if (best && (best.room >= OPEN_ROOM || this.time >= this.aiReleaseTime + GAME.waitForOpenSeconds)) this.throwBall('ai', best.target);
  }

  /** Option plays: you choose as the quarterback. Otherwise he makes the right read. */
  private runOption(option: OptionPlan): void {
    const { kind, run } = option;
    const you = this.role === 'qb';
    const attacks = this.keyAttacks(option);
    const give = you ? this.giveArmed && this.choosing : kind === 'rpo' ? !attacks : attacks && this.canPitch(option);
    if (give && kind === 'option' && (you ? this.time > this.snapTime + 0.25 : this.time >= run.start)) this.giveTo(run.to);
    else if (give && kind === 'rpo') this.handOff(run);
    if (this.holderId !== 'qb') return;
    // No pitch: he turns upfield with it. You can still pitch until you are past the back.
    if (kind === 'option' && this.time >= run.start - (you ? 0 : 0.2)) this.keep = true;
    if (kind === 'rpo' && !you && !give && this.time >= this.aiReleaseTime) {
      this.refresh();
      this.throwBall('ai');
    }
  }

  private giveTo(id: string): void {
    const qb = this.field.bodies.get('qb')!;
    const back = this.field.bodies.get(id)!;
    this.exchange = exchangeSeconds(Math.hypot(qb.x - back.x, qb.z - back.z));
    this.holderId = id;
    this.keep = false;
    this.handoffAt = this.time;
    this.targetId = null;
    this.bump();
  }

  /** Give the ball to the runner when he comes by. If he never does, the quarterback keeps it. */
  private handOff(run: RunPlan): void {
    if (this.holderId !== 'qb' || this.time < run.start || this.time > run.start + 1) return;
    const qb = this.field.bodies.get('qb');
    const runner = this.field.bodies.get(run.to);
    if (!qb || !runner || Math.hypot(qb.x - runner.x, qb.z - runner.z) > run.gap + 1.5) return;
    this.giveTo(run.to);
  }

  /** Blockers and defenders react to the ball and to the player you control. */
  private stepField(dt: number): void {
    const rel = this.ballState === 'air' ? this.release : null;
    const tau = rel ? this.ballArrivalTau(rel) : 0;
    const spot = rel ? ballPositionAt(rel.origin, rel.vel, tau) : null;
    this.field.step(
      dt,
      {
        holder: this.ballState === 'held' ? this.holderId : null,
        pass: rel && spot && { x: mToYd(spot[0]), z: mToYd(spot[2]), time: rel.time + tau, thrown: rel.time, target: rel.targetId },
        sack: true,
        keep: this.keep,
      },
      this.ctrl && { id: this.controlledId, x: this.ctrl.x, z: this.ctrl.z },
    );
    // In a block, your man moves you too.
    const body = this.field.bodies.get(this.controlledId);
    if (this.ctrl && (this.field.grabbed || this.defending) && body) {
      this.ctrl.x = body.x;
      this.ctrl.z = body.z;
    }
  }

  /** Which defender you are blocking, or could block now. */
  private updateBlock(): void {
    const { grabbed } = this.field;
    const id = this.blocking && this.canTakeOver ? grabbed ?? this.field.blockable(this.controlledId) : null;
    if (id === this.blockId && !!grabbed === this.snapshotState.blockLocked) return;
    this.blockId = id;
    this.bump();
  }

  /** The play ends when the man with the ball is tackled, steps out, or scores. */
  private checkCarrier(): void {
    if (this.ballState !== 'held') return;
    const carrier = this.players.find((p) => p.id === this.holderId);
    if (!carrier) return;
    const { tackle } = this.field;
    if (tackle) {
      const defender = this.players.find((p) => p.id === tackle.by) ?? null;
      const sack = !this.run && carrier.id === 'qb' && carrier.z < 0;
      this.finish(this.caught ? 'complete' : sack ? 'sack' : 'run', { receiver: carrier, defender });
    } else if (carrier.z >= 100 - ballOnYard(this.play) || Math.abs(carrier.x) >= GAME.moveBounds.maxAbsX) {
      this.finish(this.caught ? 'complete' : 'run', { receiver: carrier });
    }
  }

  private moveControlled(step: number, move: MoveInput): void {
    const { ctrl } = this;
    if (!ctrl) return;
    const others = this.players.filter((p) => p.id !== this.controlledId);
    if (this.defending) {
      const me = this.players.find((p) => p.id === this.controlledId);
      const him = this.ballState === 'held' ? others.find((p) => p.id === this.holderId) : undefined;
      if (!me?.engagedWith && this.lunge.drive(ctrl, him, this.time, step)) return;
      const speed = me?.engagedWith ? RUSH_SPEED : topSpeed(me?.label ?? '') * this.lunge.pace(this.time);
      steer(ctrl, move, this.aimYaw, speed, step, others);
      return;
    }
    const speed =
      this.holderId !== this.controlledId ? GAME.receiverSpeedYds : this.role === 'qb' ? GAME.qbSpeedYds : GAME.carrierSpeedYds;
    // Auto aim swings the view around, so W always means downfield there.
    steer(ctrl, move, this.aimMode === 'auto' ? 0 : this.aimYaw, speed, step, others);
  }

  private refresh(): void {
    const players = this.field.frames();
    const controlled = players.find((p) => p.id === this.controlledId);
    const live = this.phase !== 'pre-snap';

    // While blocking, he faces his man and moves with him.
    if (controlled && live && !this.field.grabbed && !(this.defending && (controlled.engagedWith || controlled.down))) {
      if (this.ctrl) {
        const speed = Math.hypot(this.ctrl.vx, this.ctrl.vz);
        controlled.x = this.ctrl.x;
        controlled.z = this.ctrl.z;
        controlled.y = 0;
        controlled.speedYds = speed;
        controlled.yaw = speed > 0.05 ? Math.atan2(this.ctrl.vx, this.ctrl.vz) : this.aimYaw;
      } else if (this.role === 'qb' && controlled.speedYds < 0.5) {
        // Auto dropback: back to the defense while moving, then face where you aim.
        controlled.yaw = this.aimYaw;
      }
    }
    this.players = players;

    if (this.ballState === 'held') {
      const holder =
        players.find((p) => p.id === this.holderId) ??
        controlled ??
        players.find((p) => p.side === 'offense');
      if (holder) {
        const sin = Math.sin(holder.yaw);
        const cos = Math.cos(holder.yaw);
        // Ball carried in the right hand, slightly in front of the body.
        const at: Vec3 = [
          ydToM(holder.x - cos * 0.38 + sin * 0.22),
          1.2,
          ydToM(holder.z + sin * 0.38 + cos * 0.22),
        ];
        // During a handoff or pitch it is on its way to the runner.
        const k = this.handoffAt > 0 && !this.caught ? (this.time - this.handoffAt) / this.exchange : 1;
        this.ballPosM = k < 1 ? at.map((v, i) => this.ballPosM[i] + (v - this.ballPosM[i]) * Math.max(0, k)) as Vec3 : at;
      }
    }
  }

  private findAimTarget(): string | null {
    const qb = this.players.find((p) => p.id === 'qb');
    if (!qb) return null;
    const dirX = Math.sin(this.aimYaw);
    const dirZ = Math.cos(this.aimYaw);
    let best: string | null = null;
    let bestAngle: number = GAME.targetAngleRad;
    for (const p of this.players) {
      if (p.side !== 'offense' || !isEligibleReceiver(p.id)) continue;
      const dx = p.x - qb.x;
      const dz = p.z - qb.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.5) continue;
      const cos = clamp((dx * dirX + dz * dirZ) / dist, -1, 1);
      const angle = Math.acos(cos);
      if (angle <= GAME.targetAngleRad && angle < bestAngle) {
        bestAngle = angle;
        best = p.id;
      }
    }
    return best;
  }

  /** Auto aim: the primary receiver for the whole play, unless you picked another read. */
  private autoTarget(): string | null {
    if (this.pickedId) return this.pickedId;
    const runsRoute = (id: string) =>
      this.play.offense.some((t) => t.id === id && isEligibleReceiver(id) && t.segments.some((seg) => seg.type !== 'block'));
    return [...playReads(this.play), ...this.play.offense.map((t) => t.id)].find(runsRoute) ?? null;
  }

  /** Auto aim: turn the view smoothly to the target, or to the ball in the air as a receiver. */
  private turnToTarget(step: number): void {
    const eye = this.players.find((p) => p.id === this.controlledId);
    const target = this.players.find((p) => p.id === this.targetId);
    let at: [number, number, number] | null = null;
    if (this.defending) at = [mToYd(this.ballPosM[0]), mToYd(this.ballPosM[1]), mToYd(this.ballPosM[2])];
    else if (this.blocking) {
      // A steady view straight downfield, so the movement keys never change direction.
      if (eye) at = [eye.x, mToYd(GAME.eyeHeightM) - 1, eye.z + 10];
    } else if (this.holderId === this.controlledId && (this.role !== 'qb' || this.keep)) {
      // Carrying the ball: look where you are running.
      const body = this.field.bodies.get(this.controlledId);
      if (body && Math.hypot(body.vx, body.vz) > 1) at = [body.x + body.vx, mToYd(1.5), body.z + body.vz];
    } else if (this.role === 'qb') at = target ? [target.x, mToYd(GAME.catchHeightM), target.z] : null;
    else if (this.ballState === 'air') at = [mToYd(this.ballPosM[0]), mToYd(this.ballPosM[1]), mToYd(this.ballPosM[2])];
    if (!eye || !at) return;
    const dx = at[0] - eye.x;
    const dz = at[2] - eye.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) return;
    const k = 1 - Math.exp(-GAME.autoTurnPerSecond * step);
    const turn = Math.atan2(dx, dz) - this.aimYaw;
    this.aimYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    this.aimYaw = Math.atan2(Math.sin(this.aimYaw), Math.cos(this.aimYaw));
    const pitch = clamp(Math.atan2(at[1] - mToYd(GAME.eyeHeightM), dist), GAME.aimPitchMin, GAME.aimPitchMax);
    this.aimPitch += (pitch - this.aimPitch) * k;
  }

  private predictPlayer(id: string, futureTime: number): [number, number] {
    const bounds = GAME.moveBounds;
    if (this.ctrl && id === this.controlledId) {
      const dt = futureTime - this.time;
      return [
        clamp(this.ctrl.x + this.ctrl.vx * dt, -bounds.maxAbsX, bounds.maxAbsX),
        clamp(this.ctrl.z + this.ctrl.vz * dt, bounds.minZ, bounds.maxZ),
      ];
    }
    const body = this.field.bodies.get(id);
    if (!body) return [0, 0];
    const dt = Math.max(0, futureTime - this.time);
    // Defenders react as they go, so only their current speed is known.
    if (this.play.defense.some((t) => t.id === id)) return [body.x + body.vx * dt, body.z + body.vz * dt];
    const at = (t: number) => evaluatePlayerAtTime(this.play, id, t)!;
    const now = at(this.time);
    const later = at(futureTime);
    return [body.x + later.x - now.x, body.z + later.z - now.z];
  }

  /**
   * Aim a pass at where the receiver will be when the ball gets there.
   * The flight time and the receiver's future position are solved together,
   * so receivers who run their route (auto) are hit in stride.
   */
  private solvePassTo(targetId: string, origin: Vec3): Vec3 | null {
    let flight = 0.6;
    let px = 0;
    let pz = 0;
    let launch: Vec3 | null = null;
    for (let i = 0; i < 5; i += 1) {
      [px, pz] = this.predictPlayer(targetId, this.time + flight);
      const solution = solveLeadPass({
        qbPos: origin,
        receiverPos: [ydToM(px), GAME.catchHeightM, ydToM(pz)],
        receiverVel: [0, 0, 0],
        passSpeed: GAME.passSpeedMps,
        maxFlightTime: 7,
      });
      if (!solution) return null;
      launch = solution.launchVelocity;
      flight = solution.flightTime;
    }
    return launch;
  }

  private throwBall(kind: 'user' | 'ai', to?: string): void {
    if (this.ballState !== 'held' || this.release) return;
    const holder = this.players.find((p) => p.id === 'qb') ?? this.players.find((p) => p.side === 'offense');
    if (!holder) return;
    const origin: Vec3 = [ydToM(holder.x), GAME.releaseHeightM, ydToM(holder.z)];

    // On an RPO the throw goes to the read. Otherwise the simulated quarterback always throws to you.
    const reads = this.option ? playReads(this.play) : [];
    let targetId: string | null = to ? to : kind === 'ai' ? (reads.includes(this.controlledId) ? this.controlledId : reads[0] ?? this.controlledId) : this.targetId;
    let launch: Vec3 | null = null;
    if (targetId && targetId !== 'qb') launch = this.solvePassTo(targetId, origin);
    if (kind === 'ai' && !launch) return; // try again next step

    if (!launch) {
      // No receiver under the reticle: throw to the spot of turf the reticle covers.
      const reachM = this.aimPitch < -0.01 ? GAME.eyeHeightM / Math.tan(-this.aimPitch) : Infinity;
      const distM = clamp(reachM, ydToM(GAME.freeThrowMinYds), ydToM(GAME.freeThrowMaxYds));
      const solution = solveLeadPass({
        qbPos: origin,
        receiverPos: [origin[0] + Math.sin(this.aimYaw) * distM, 0, origin[2] + Math.cos(this.aimYaw) * distM],
        receiverVel: [0, 0, 0],
        passSpeed: GAME.passSpeedMps,
        maxFlightTime: 7,
      });
      if (!solution) return;
      launch = solution.launchVelocity;
      targetId = null;
    }

    this.release = { origin, vel: launch, time: this.time, targetId };
    this.ballState = 'air';
    this.trailM = [origin];
    this.ballPosM = origin;
    this.targetId = targetId;
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  private updateBall(): void {
    const rel = this.release;
    if (!rel) return;
    const tau = Math.max(0, this.time - rel.time);
    const posM = ballPositionAt(rel.origin, rel.vel, tau);
    this.ballPosM = posM;
    this.trailM.push(posM);
    if (this.trailM.length > GAME.trailMax) this.trailM.splice(0, this.trailM.length - GAME.trailMax);

    const ballX = mToYd(posM[0]);
    const ballY = mToYd(posM[1]);
    const ballZ = mToYd(posM[2]);

    if (
      Math.abs(ballX) > FIELD.halfWidthYds + 0.3 ||
      ballZ > FIELD.defenseEndZoneBackZ - ballOnYard(this.play) ||
      ballZ < FIELD.offenseEndZoneBackZ - ballOnYard(this.play)
    ) {
      this.finish('out-of-bounds', {});
      return;
    }

    if (ballY >= GAME.catchMinHeightM && ballY <= GAME.catchMaxHeightM) {
      // You cut in front of the throw and go for it.
      const you = this.defending && this.armed ? this.players.find((p) => p.id === this.controlledId) : undefined;
      if (you && Math.hypot(you.x - ballX, you.z - ballZ) <= GAME.catchRadiusYds) {
        this.finish('interception', { defender: you, targetId: rel.targetId });
        return;
      }
      // The locked target has first claim on the ball when it is in reach.
      if (rel.targetId) {
        const target = this.players.find((p) => p.id === rel.targetId);
        if (target) {
          const d = Math.hypot(target.x - ballX, target.z - ballZ);
          if (d <= GAME.catchRadiusYds) {
            this.resolveCatch(target);
            return;
          }
        }
      }
      let best: PlayerFrame | null = null;
      let bestD: number = GAME.catchRadiusYds;
      for (const p of this.players) {
        if (p.side !== 'offense' || !isEligibleReceiver(p.id)) continue;
        const d = Math.hypot(p.x - ballX, p.z - ballZ);
        if (d <= bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best) {
        this.resolveCatch(best);
        return;
      }
    }

    if (posM[1] <= 0.02) {
      this.finish('incomplete', {});
    }
  }

  /** Time after release (seconds) when the ball drops to catch height. */
  private ballArrivalTau(rel: { origin: Vec3; vel: Vec3 }): number {
    const dy = GAME.catchHeightM - rel.origin[1];
    const disc = rel.vel[1] * rel.vel[1] - 2 * GRAVITY * dy;
    if (disc <= 0) return 0;
    return (rel.vel[1] + Math.sqrt(disc)) / GRAVITY;
  }

  /**
   * Resolve a pass that has reached a receiver. Separation and lead accuracy are
   * measured where the ball and the receiver meet, not where the check fires:
   * the receiver and the nearest defender are projected forward to the arrival time.
   */
  private resolveCatch(receiver: PlayerFrame): void {
    const rel = this.release;
    if (!rel) return;
    const arriveTau = this.ballArrivalTau(rel);
    const remaining = Math.max(0, arriveTau - (this.time - rel.time));
    const arriveTime = this.time + remaining;
    const arrival = ballPositionAt(rel.origin, rel.vel, arriveTau);
    const [rx, rz] = this.predictPlayer(receiver.id, arriveTime);

    let defender: PlayerFrame | null = null;
    let defenderDist = Infinity;
    for (const p of this.players) {
      if (p.side !== 'defense') continue;
      const [dx, dz] = this.predictPlayer(p.id, arriveTime);
      const d = Math.hypot(dx - rx, dz - rz);
      if (d < defenderDist) {
        defenderDist = d;
        defender = p;
      }
    }
    const info: CatchInfo = {
      receiver,
      defender,
      separationYds: defender ? defenderDist : null,
      leadMissYds: Math.hypot(rx - mToYd(arrival[0]), rz - mToYd(arrival[2])),
      targetId: rel.targetId,
    };

    // You only pick it off with a click. Being there is still enough to break it up.
    const yours = this.defending && defender?.id === this.controlledId;
    if (defender && (yours ? this.armed && defenderDist <= GAME.defendRadiusYds : defenderDist <= GAME.pickRadiusYds)) {
      this.finish('interception', info);
      return;
    }
    if (defender && defenderDist <= GAME.defendRadiusYds) {
      this.finish('defended', info);
      return;
    }
    if (receiver.id === this.controlledId) {
      if (this.armed) {
        this.catchBall(receiver, info);
      } else {
        this.finish('dropped', info);
      }
      return;
    }
    this.catchBall(receiver, info);
  }

  /** You clicked just now to catch the ball. */
  private get armed(): boolean {
    return this.catchPressTime !== null && this.catchArmedUntil >= this.time - 1e-9;
  }

  /** A catch: the receiver runs with it until he is tackled. */
  private catchBall(receiver: PlayerFrame, info: CatchInfo): void {
    this.caught = { info, time: this.time, z: receiver.z };
    this.holderId = receiver.id;
    this.ballState = 'held';
    this.targetId = null;
    this.refresh();
    this.bump();
  }

  private finish(kind: GameOutcomeKind, info: CatchInfo): void {
    if (this.phase === 'result') return;
    const rel = this.release;
    const receiver = info.receiver ?? null;
    const defender = info.defender ?? null;
    const { caught } = this;
    /** The moment the ball got there. */
    const arrived = caught?.time ?? this.time;
    const armed = caught !== null || this.catchArmedUntil >= this.time - 1e-9;
    const targetId = (caught?.info ?? info).targetId ?? rel?.targetId ?? null;
    const targetFrame = targetId ? this.players.find((p) => p.id === targetId) ?? null : null;
    const receiverLabel = receiver?.label ?? targetFrame?.label ?? null;
    const yardsGained = (kind === 'complete' || kind === 'run') && receiver ? Math.round(receiver.z) : 0;

    let timingGrade: TimingGrade = 'none';
    let timingDelta: number | null = null;
    const touchdown = (kind === 'run' || kind === 'complete') && !!receiver && receiver.z >= 100 - ballOnYard(this.play);
    if (this.role === 'qb') {
      if (rel && this.plantTime !== null) {
        timingDelta = rel.time - this.plantTime;
        const start = this.windowStart ?? this.plantTime;
        const end = this.windowEnd ?? this.plantTime + 1.2;
        timingGrade = rel.time < start - 0.05 ? 'early' : rel.time > end + 0.1 ? 'late' : 'on-time';
      }
    } else if (receiver && receiver.id === this.controlledId) {
      if (this.catchPressTime === null) {
        timingGrade = 'none';
      } else {
        timingDelta = arrived - this.catchPressTime;
        timingGrade = armed ? 'on-time' : 'early';
      }
    }
    const pressed = this.catchPressTime !== null;
    const pressDelta = pressed ? arrived - (this.catchPressTime as number) : null;

    let title: string;
    let detail: string;
    const you = defender?.id === this.controlledId;
    const tackler = you ? 'You' : defender?.label;
    switch (kind) {
      case 'complete':
        title = touchdown ? 'Touchdown!' : yardsGained >= 0 ? `Complete — ${yardsGained} yd gain` : `Complete — ${-yardsGained} yd loss`;
        detail = `${receiverLabel ?? 'The receiver'} made the catch. ${
          defender ? `${tackler} made the tackle.` : touchdown ? 'Nobody caught him.' : 'The play ended out of bounds.'
        }`;
        break;
      case 'run':
        title = touchdown ? 'Touchdown!' : yardsGained >= 0 ? `Run — ${yardsGained} yd gain` : `Run — ${-yardsGained} yd loss`;
        detail = defender
          ? `${tackler} made the tackle.`
          : touchdown ? `${receiverLabel} went all the way.` : `${receiverLabel ?? 'The runner'} went out of bounds.`;
        break;
      case 'defended':
        title = 'Incomplete — pass broken up';
        detail = `${you ? 'You were' : `${defender?.label ?? 'A defender'} was`} right on ${receiverLabel ?? 'the receiver'}.`;
        break;
      case 'interception':
        title = 'Interception';
        detail = `${tackler ?? 'A defender'} jumped the throw.`;
        break;
      case 'dropped':
        title = 'Incomplete — dropped';
        detail = pressed
          ? 'You pressed too early. Press again as the ball arrives.'
          : 'You did not press the mouse when the ball arrived.';
        break;
      case 'out-of-bounds':
        title = 'Incomplete — out of bounds';
        detail = 'The pass landed outside the field.';
        break;
      case 'sack':
        title = 'Sack — no throw';
        detail = defender
          ? `${tackler} got to the quarterback.`
          : this.role === 'qb' ? 'You held the ball too long. Click to throw.' : 'The play ended before the throw.';
        break;
      default:
        title = 'Incomplete — ball hit the turf';
        detail = 'The pass landed with no receiver there.';
        break;
    }

    const read = this.readResult(kind);
    const gained = (kind === 'complete' || kind === 'run') && (touchdown || yardsGained >= 4);
    const result: GameResult = {
      kind,
      title,
      detail,
      good: this.defending ? !gained : kind === 'complete' ? read?.right !== false : gained && read?.right !== false,
      rows: [],
      receiverLabel,
      defenderLabel: defender?.label ?? null,
      targetLabel: targetFrame?.label ?? null,
      yardsGained,
      releaseTime: rel?.time ?? null,
      plantTime: this.plantTime,
      windowStart: this.windowStart,
      windowEnd: this.windowEnd,
      timingGrade,
      timingDelta,
      pressDelta,
      pressed,
      separationYds: (caught?.info ?? info).separationYds ?? null,
      leadMissYds: (caught?.info ?? info).leadMissYds ?? null,
      touchdown,
      read,
      yardsAfterCatch: caught && receiver ? Math.round(receiver.z) - Math.round(caught.z) : null,
    };
    result.rows = this.defending ? this.defenseRows(result, defender, receiver) : feedbackRows(result, this.role);
    this.result = result;
    this.phase = 'result';
    if (this.ballState === 'air') this.ballState = 'dead';
    this.refresh();
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  /** Where to go on defense: your man, your zone, or where the throw comes down. */
  private marker(): Marker | null {
    if (!this.defending || this.phase === 'result') return null;
    const rel = this.release;
    if (this.ballState === 'air' && rel) {
      const spot = ballPositionAt(rel.origin, rel.vel, this.ballArrivalTau(rel));
      return { x: mToYd(spot[0]), z: mToYd(spot[2]) };
    }
    if (this.holderId !== 'qb') return null;
    const job = this.field.job(this.controlledId);
    if (job.kind === 'man') return this.field.bodies.get(job.covers) ?? null;
    return job.kind === 'zone' ? { x: job.x, z: job.z } : null;
  }

  /** Your assignment on defense, in words. */
  get jobText(): string {
    const job: Job = this.field.job(this.controlledId);
    if (job.kind === 'rush') return 'Rush the quarterback';
    if (job.kind === 'zone') return job.z > 13 ? 'Guard the deep zone' : 'Guard the short zone';
    return `Cover ${this.play.offense.find((t) => t.id === job.covers)?.label ?? 'your man'}`;
  }

  private defenseRows(result: GameResult, defender: PlayerFrame | null, receiver: PlayerFrame | null): FeedbackRow[] {
    const { kind, yardsGained } = result;
    const me = this.players.find((p) => p.id === this.controlledId)!;
    const made = defender?.id === me.id;
    const moved = kind === 'complete' || kind === 'run';
    const did = { complete: 'You made the tackle', run: 'You made the tackle', sack: 'You got the sack', interception: 'You picked it off', defended: 'You broke it up' }[kind as string];
    const at = receiver ?? { x: mToYd(this.ballPosM[0]), z: mToYd(this.ballPosM[2]) };
    return [
      { label: 'Your job', value: this.jobText, grade: 'none' },
      {
        label: 'Your play',
        value: made && did ? did : `${Math.hypot(me.x - at.x, me.z - at.z).toFixed(1)} yd from the ball at the end`,
        grade: made ? 'good' : 'none',
      },
      { label: 'Yards allowed', value: moved ? `${yardsGained} yd` : 'None', grade: !moved || yardsGained < 4 ? 'good' : yardsGained < 10 ? 'ok' : 'bad' },
    ];
  }

  /** Was giving, keeping or throwing the right choice for what the defender did? */
  private readResult(kind: GameOutcomeKind): GameResult['read'] {
    const { option } = this;
    if (!option || this.role !== 'qb') return null;
    const { attacks } = this.field;
    const gave = this.handoffAt > 0;
    if (!gave && kind === 'sack' && option.kind === 'rpo') return { right: false, text: 'You held the ball too long' };
    const key = this.players.find((p) => p.id === option.key)?.label ?? 'The defender';
    const right = option.kind === 'rpo' ? gave !== attacks : gave === attacks;
    const did = option.kind === 'rpo' ? (attacks ? 'attacked the run' : 'dropped back') : attacks ? 'came at you' : 'stayed with the back';
    const best = option.kind === 'rpo' ? (attacks ? 'throw' : 'hand it off') : attacks ? 'pitch' : 'keep it';
    return { right, text: `${right ? 'Right' : 'Wrong'}: ${key} ${did}, so ${best}` };
  }

  private buildSnapshot(): GameSnapshot<GameResult> {
    const target = this.targetId ? this.players.find((p) => p.id === this.targetId) : undefined;
    return {
      time: this.time,
      snapTime: this.snapTime,
      phase: this.phase,
      players: this.players,
      controlledId: this.controlledId,
      holderId: this.ballState === 'held' ? this.holderId : null,
      blocking: this.blocking,
      blockId: this.blockId,
      blockLocked: this.field.grabbed !== null,
      option:
        this.option && this.role === 'qb' && (this.phase === 'pre-snap' || this.choosing)
          ? { kind: this.option.kind, key: this.option.key, armed: this.giveArmed }
          : null,
      role: this.role,
      ball: {
        state: this.ballState,
        x: mToYd(this.ballPosM[0]),
        yYds: mToYd(this.ballPosM[1]),
        z: mToYd(this.ballPosM[2]),
        trailM: this.trailM,
      },
      aimYaw: this.aimYaw,
      aimPitch: this.aimPitch,
      targetId: this.targetId,
      targetLabel: target?.label ?? null,
      catchArmed: this.armed,
      marker: this.marker(),
      blocked: this.defending && !!this.field.bodies.get(this.controlledId)?.foe,
      meter: null,
      result: this.result,
    };
  }
}
