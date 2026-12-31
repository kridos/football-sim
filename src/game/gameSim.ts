import { ballPositionAt, solveLeadPass } from '../sim/ballistics';
import { evaluateWithContact, type ContactPlayerFrame } from '../sim/contact';
import { evaluatePlayAtTime, type PlayerFrame } from '../sim/evaluate';
import { FIELD, GRAVITY, clamp, mToYd, ydToM } from '../sim/units';
import { ballOnYard, type PlayDocument, type Vec3 } from '../types/play';

/**
 * Interactive game simulation (QB mode and receiver mode).
 *
 * The play document is still the source of truth: every player who is NOT
 * under manual (WASD) control follows the routes in the document through
 * evaluatePlayAtTime. The controlled player can either follow the same
 * routes (control = 'auto') or be moved with WASD (control = 'wasd').
 *
 * Ball physics run in meters; the snapshot reports the ball in field yards
 * so the renderer can draw it in the same units as the field.
 * This module has no React or Three.js scene dependencies and is unit tested.
 */

export type GamePhase = 'pre-snap' | 'live' | 'result';
export type GameControl = 'auto' | 'wasd';
export type GameRoleId = 'qb' | 'rb' | 'te' | 'wr1' | 'wr2' | 'wr3';
export const RECEIVER_ROLES: GameRoleId[] = ['rb', 'te', 'wr1', 'wr2', 'wr3'];
export const GAME_ROLE_LABELS: Record<GameRoleId, string> = {
  qb: 'QB',
  rb: 'RB',
  te: 'TE',
  wr1: 'WR1',
  wr2: 'WR2',
  wr3: 'WR3',
};

export type GameOutcomeKind =
  | 'complete'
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
  maxStepSeconds: 0.25,
  moveBounds: { maxAbsX: 26.2, minZ: -9.5, maxZ: 70 },
  /** Free throws (no receiver under the reticle) land where the reticle meets the turf, within these limits. */
  freeThrowMinYds: 4,
  freeThrowMaxYds: 50,
  /** Closest a WASD player can get to another player. Below pickRadiusYds, so tight coverage still matters. */
  bodyYds: 0.55,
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

export interface GameResult {
  kind: GameOutcomeKind;
  title: string;
  detail: string;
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
}

export interface GameSnapshot {
  time: number;
  snapTime: number;
  phase: GamePhase;
  players: ContactPlayerFrame[];
  controlledId: string;
  role: GameRoleId;
  ball: GameBallState;
  aimYaw: number;
  aimPitch: number;
  /** Receiver under the reticle (QB role) or the locked target (ball in air). */
  targetId: string | null;
  targetLabel: string | null;
  catchArmed: boolean;
  result: GameResult | null;
}

export type RowGrade = 'good' | 'ok' | 'bad' | 'none';
export interface FeedbackRow {
  label: string;
  value: string;
  grade: RowGrade;
}

const LINEMEN = new Set(['lt', 'lg', 'c', 'rg', 'rt']);

export function isEligibleReceiver(id: string): boolean {
  return id !== 'qb' && !LINEMEN.has(id);
}

/** Roles a player can pick for this play: QB plus the eligible receivers that exist. */
export function getAvailableRoles(play: PlayDocument): GameRoleId[] {
  const roles: GameRoleId[] = [];
  if (play.offense.some((t) => t.id === 'qb')) roles.push('qb');
  for (const id of RECEIVER_ROLES) if (play.offense.some((t) => t.id === id)) roles.push(id);
  return roles.length > 0 ? roles : ['qb'];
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

  private readonly snapTime: number;
  private readonly plantTime: number | null;
  private readonly windowStart: number | null;
  private readonly windowEnd: number | null;
  private readonly aiReleaseTime: number;
  private readonly endTime: number;

  private time = 0;
  private phase: GamePhase = 'pre-snap';
  private aimYaw = 0;
  private aimPitch = -0.05;
  /** Manual movement override for the controlled player (WASD only). */
  private ctrl: { x: number; z: number; vx: number; vz: number } | null = null;
  private players: ContactPlayerFrame[] = [];
  private ballState: 'held' | 'air' | 'dead' = 'held';
  private ballPosM: Vec3 = [0, 0, 0];
  private release: { origin: Vec3; vel: Vec3; time: number; targetId: string | null } | null = null;
  private trailM: Vec3[] = [];
  private targetId: string | null = null;
  private catchArmedUntil = -1;
  private catchPressTime: number | null = null;
  private result: GameResult | null = null;
  private snapshotState: GameSnapshot;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(config: GameConfig) {
    this.play = config.play;
    const roles = getAvailableRoles(config.play);
    this.role = roles.includes(config.role) ? config.role : roles[0];
    this.control = config.control;
    this.controlledId = this.role === 'qb' ? 'qb' : this.role;
    this.snapTime = config.play.snapTime;
    this.plantTime = eventTime(config.play, 'DROP_PLANT');
    this.windowStart = eventTime(config.play, 'THROW_WINDOW_START');
    this.windowEnd = eventTime(config.play, 'THROW_WINDOW_END');
    const release = eventTime(config.play, 'PASS_RELEASE');
    this.aiReleaseTime = release ?? (this.plantTime !== null ? this.plantTime + 0.5 : this.snapTime + 1.5);
    this.endTime = Math.max(config.play.duration, this.snapTime + 1.0);
    this.trailM = [];
    this.snapshotState = {
      time: 0,
      snapTime: this.snapTime,
      phase: 'pre-snap',
      players: [],
      controlledId: this.controlledId,
      role: this.role,
      ball: { state: 'held', x: 0, yYds: 0, z: 0, trailM: [] },
      aimYaw: 0,
      aimPitch: 0,
      targetId: null,
      targetLabel: null,
      catchArmed: false,
      result: null,
    };
    this.reset();
  }

  reset(): void {
    this.time = Math.max(0, this.snapTime - GAME.preSnapLead);
    this.phase = 'pre-snap';
    this.aimYaw = 0;
    this.aimPitch = -0.05;
    this.ctrl = null;
    this.ballState = 'held';
    this.release = null;
    this.trailM = [];
    this.targetId = null;
    this.catchArmedUntil = -1;
    this.catchPressTime = null;
    this.result = null;
    this.refresh();
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  getSnapshot = (): GameSnapshot => this.snapshotState;

  /**
   * Mouse movement in pixels turns the view (aim) and pitches it up or down.
   * Moving the mouse right turns the view to the right: facing +Z, screen-right
   * is -X, so a rightward move lowers the yaw (yaw 0 = straight downfield).
   */
  aim(dxPx: number, dyPx: number): void {
    if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return;
    // No limit: you can look all the way around. Wrapped to -PI..PI.
    const yaw = this.aimYaw - dxPx * GAME.aimYawPerPx;
    this.aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    this.aimPitch = clamp(this.aimPitch - dyPx * GAME.aimPitchPerPx, GAME.aimPitchMin, GAME.aimPitchMax);
    this.snapshotState = this.buildSnapshot();
  }

  /** Primary mouse button: throw as the QB, or arm a catch as a receiver. */
  press(): void {
    if (this.phase !== 'live') return;
    if (this.role === 'qb') {
      if (this.ballState === 'held') this.throwBall('user');
      return;
    }
    this.catchPressTime = this.time;
    this.catchArmedUntil = this.time + GAME.catchArmSeconds;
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
      const start = evaluatePlayAtTime(this.play, this.snapTime).players.find((p) => p.id === this.controlledId);
      if (this.control === 'wasd' && this.ctrl === null && start) {
        this.ctrl = { x: start.x, z: start.z, vx: 0, vz: 0 };
      }
      this.bump();
    }

    if (this.phase === 'live') {
      if (this.ctrl) this.moveControlled(step, move);
      if (this.role !== 'qb' && this.ballState === 'held' && this.time >= this.aiReleaseTime) {
        this.refresh();
        this.throwBall('ai');
      }
    }

    this.refresh();

    if (this.phase === 'live' && this.ballState === 'held' && this.role === 'qb') {
      const target = this.findAimTarget();
      if (target !== this.targetId) {
        this.targetId = target;
        this.bump();
      }
    }

    if (this.ballState === 'air') this.updateBall();

    if (this.catchArmedUntil >= 0 && this.catchArmedUntil < this.time - 1e-9) {
      this.catchArmedUntil = -1;
      this.bump();
    }

    if (this.phase === 'live' && this.ballState === 'held' && this.time >= this.endTime) {
      this.finish('sack', {});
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

  private moveControlled(step: number, move: MoveInput): void {
    const ctrl = this.ctrl;
    if (!ctrl) return;
    const f = (move.forward ? 1 : 0) - (move.back ? 1 : 0);
    const r = (move.right ? 1 : 0) - (move.left ? 1 : 0);
    if (f !== 0 || r !== 0) {
      const sinY = Math.sin(this.aimYaw);
      const cosY = Math.cos(this.aimYaw);
      // forward = (sin yaw, cos yaw), right = (-cos yaw, sin yaw)
      const dx = f * sinY - r * cosY;
      const dz = f * cosY + r * sinY;
      const len = Math.hypot(dx, dz) || 1;
      const speed = this.role === 'qb' ? GAME.qbSpeedYds : GAME.receiverSpeedYds;
      ctrl.vx = (dx / len) * speed;
      ctrl.vz = (dz / len) * speed;
    } else {
      ctrl.vx = 0;
      ctrl.vz = 0;
    }
    const bounds = GAME.moveBounds;
    ctrl.x += ctrl.vx * step;
    ctrl.z += ctrl.vz * step;
    for (const p of this.players) {
      if (p.id === this.controlledId) continue;
      const dx = ctrl.x - p.x;
      const dz = ctrl.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= GAME.bodyYds || d < 1e-6) continue;
      ctrl.x = p.x + (dx / d) * GAME.bodyYds;
      ctrl.z = p.z + (dz / d) * GAME.bodyYds;
    }
    ctrl.x = clamp(ctrl.x, -bounds.maxAbsX, bounds.maxAbsX);
    ctrl.z = clamp(ctrl.z, bounds.minZ, bounds.maxZ);
  }

  private refresh(): void {
    const base = evaluateWithContact(this.play, this.time);
    const players = base.players.map((p) => ({ ...p }));
    const baseControlled = base.players.find((p) => p.id === this.controlledId);
    const controlled = players.find((p) => p.id === this.controlledId);
    const live = this.phase !== 'pre-snap';

    if (controlled && baseControlled && live) {
      if (this.ctrl) {
        const speed = Math.hypot(this.ctrl.vx, this.ctrl.vz);
        controlled.x = this.ctrl.x;
        controlled.z = this.ctrl.z;
        controlled.y = 0;
        controlled.speedYds = speed;
        controlled.yaw = speed > 0.05 ? Math.atan2(this.ctrl.vx, this.ctrl.vz) : this.aimYaw;
      } else if (this.role === 'qb' && baseControlled.speedYds < 0.5) {
        // Auto dropback: back to the defense while moving, then face where you aim.
        controlled.yaw = this.aimYaw;
      }
    }
    this.players = players;

    if (this.ballState === 'held') {
      const holder =
        (this.role === 'qb' ? controlled : players.find((p) => p.id === 'qb')) ??
        controlled ??
        players.find((p) => p.side === 'offense');
      if (holder) {
        const sin = Math.sin(holder.yaw);
        const cos = Math.cos(holder.yaw);
        // Ball carried in the right hand, slightly in front of the body.
        this.ballPosM = [
          ydToM(holder.x - cos * 0.38 + sin * 0.22),
          1.2,
          ydToM(holder.z + sin * 0.38 + cos * 0.22),
        ];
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

  private predictPlayer(id: string, futureTime: number): [number, number] {
    const bounds = GAME.moveBounds;
    if (this.ctrl && id === this.controlledId) {
      const dt = futureTime - this.time;
      return [
        clamp(this.ctrl.x + this.ctrl.vx * dt, -bounds.maxAbsX, bounds.maxAbsX),
        clamp(this.ctrl.z + this.ctrl.vz * dt, bounds.minZ, bounds.maxZ),
      ];
    }
    const frame = evaluateWithContact(this.play, futureTime);
    const p = frame.players.find((q) => q.id === id);
    return p ? [p.x, p.z] : [0, 0];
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

  private throwBall(kind: 'user' | 'ai'): void {
    if (this.ballState !== 'held' || this.release) return;
    const holder = this.players.find((p) => p.id === 'qb') ?? this.players.find((p) => p.side === 'offense');
    if (!holder) return;
    const origin: Vec3 = [ydToM(holder.x), GAME.releaseHeightM, ydToM(holder.z)];

    let targetId: string | null = kind === 'ai' ? this.controlledId : this.targetId;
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

    if (defender && defenderDist <= GAME.pickRadiusYds) {
      this.finish('interception', info);
      return;
    }
    if (defender && defenderDist <= GAME.defendRadiusYds) {
      this.finish('defended', info);
      return;
    }
    if (receiver.id === this.controlledId) {
      if (this.catchPressTime !== null && this.catchArmedUntil >= this.time - 1e-9) {
        this.finish('complete', info);
      } else {
        this.finish('dropped', info);
      }
      return;
    }
    this.finish('complete', info);
  }

  private finish(kind: GameOutcomeKind, info: CatchInfo): void {
    if (this.phase === 'result') return;
    const rel = this.release;
    const receiver = info.receiver ?? null;
    const defender = info.defender ?? null;
    const targetId = info.targetId ?? rel?.targetId ?? null;
    const targetFrame = targetId ? this.players.find((p) => p.id === targetId) ?? null : null;
    const receiverLabel = receiver?.label ?? targetFrame?.label ?? null;
    const yardsGained = kind === 'complete' && receiver ? Math.round(receiver.z) : 0;

    let timingGrade: TimingGrade = 'none';
    let timingDelta: number | null = null;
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
        timingDelta = this.time - this.catchPressTime;
        timingGrade = this.catchArmedUntil >= this.time - 1e-9 ? 'on-time' : 'early';
      }
    }
    const pressed = this.catchPressTime !== null;
    const pressDelta = pressed ? this.time - (this.catchPressTime as number) : null;

    let title: string;
    let detail: string;
    switch (kind) {
      case 'complete':
        title = yardsGained >= 0 ? `Complete — ${yardsGained} yd gain` : `Complete — ${-yardsGained} yd loss`;
        detail = `${receiverLabel ?? 'The receiver'} made the catch.`;
        break;
      case 'defended':
        title = 'Incomplete — pass broken up';
        detail = `${defender?.label ?? 'A defender'} was right on ${receiverLabel ?? 'the receiver'}.`;
        break;
      case 'interception':
        title = 'Interception';
        detail = `${defender?.label ?? 'A defender'} jumped the throw.`;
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
        detail = this.role === 'qb' ? 'You held the ball too long. Click to throw.' : 'The play ended before the throw.';
        break;
      default:
        title = 'Incomplete — ball hit the turf';
        detail = 'The pass landed with no receiver there.';
        break;
    }

    this.result = {
      kind,
      title,
      detail,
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
      separationYds: info.separationYds ?? null,
      leadMissYds: info.leadMissYds ?? null,
    };
    this.phase = 'result';
    if (this.ballState === 'air') this.ballState = 'dead';
    this.refresh();
    this.snapshotState = this.buildSnapshot();
    this.bump();
  }

  private buildSnapshot(): GameSnapshot {
    const target = this.targetId ? this.players.find((p) => p.id === this.targetId) : undefined;
    return {
      time: this.time,
      snapTime: this.snapTime,
      phase: this.phase,
      players: this.players,
      controlledId: this.controlledId,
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
      catchArmed: this.catchPressTime !== null && this.catchArmedUntil >= this.time - 1e-9,
      result: this.result,
    };
  }
}
