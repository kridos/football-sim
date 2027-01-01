import { FieldSim, RUSH_SPEED, topSpeed, type ContactPlayerFrame } from '../sim/contact';
import { playBallAt } from '../sim/playBall';
import { FIELD, clamp, ydToM } from '../sim/units';
import { ballOnYard, type PlayDocument, type TeamSide, type Vec3 } from '../types/play';
import {
  GAME,
  NO_MOVE,
  defaultRole,
  type FeedbackRow,
  type GameAim,
  type GameControl,
  type GamePhase,
  type GameRoleId,
  type GameSnapshot,
  type MoveInput,
  type PlayResult,
} from './gameSim';
import { Lunge, MOVE_BOUNDS, steer, type Steered } from './steer';

/**
 * Kicking plays you can play: kickoff, onside kick, punt and field goal, as anybody on the field.
 *
 *  - Kicker and punter: aim, then click while the bar is in the gold part. That starts the play.
 *  - Return team: click as the ball arrives to catch it, then run. Space calls a fair catch.
 *    Everyone else on that team blocks.
 *  - Kicking team: run down and tackle the returner.
 *  - Rushers: get to the ball and click to block the kick.
 *
 * Until somebody fields the ball the teams follow the drawn play. The return itself is a normal
 * FieldSim turned half way around: the return team becomes its offense and runs toward +Z.
 * Ball positions are field yards here; only the trail is in meters, like in GameSim.
 */

export type KickKind = 'kickoff' | 'onside' | 'punt' | 'field-goal';

const GRAVITY = 9.81 / 0.9144;
const DT = 1 / 30;

interface KickSpec {
  /** Yards the ball carries at full power, and seconds in the air. */
  yards: number;
  hang: number;
  /** Part of the power bar to hit. */
  sweet: readonly [number, number];
}

const KICKS: Record<KickKind, KickSpec> = {
  kickoff: { yards: 72, hang: 4.4, sweet: [0.78, 0.9] },
  punt: { yards: 67, hang: 4.5, sweet: [0.82, 0.94] },
  onside: { yards: 22, hang: 1.5, sweet: [0.4, 0.52] },
  'field-goal': { yards: 66, hang: 2.8, sweet: [0.84, 0.96] },
};

/** Seconds for the power bar to go up and down again. */
const METER_SECONDS = 1.7;
const CATCH_REACH = 1.5;
const BLOCK_REACH = 1.2;
/** A rusher with his hands up, in yards. */
const BLOCK_HEIGHT = 3.2;
const LOOSE_SECONDS = 7;
const KICKOFF_LEGAL_YDS = 10;
/** How often the first man on the return team bobbles an onside kick: one hit in the gold, and any other. */
const MUFF = { good: 0.55, other: 0.15 };

/** Which kick a play is, from who is on the field. Null when nobody kicks. */
export function kickKind(play: PlayDocument): KickKind | null {
  const has = (id: string) => play.offense.some((t) => t.id === id);
  if (!play.events.some((e) => e.type === 'KICK')) return null;
  if (has('h') && has('k')) return 'field-goal';
  const returner = play.defense.find((t) => t.id === 'ret');
  if (!returner) return null;
  if (has('p')) return 'punt';
  if (has('k')) return returner.startPos[1] < 25 ? 'onside' : 'kickoff';
  return null;
}

export interface KickConfig {
  play: PlayDocument;
  role?: GameRoleId;
  control?: GameControl;
  aimMode?: GameAim;
  /** Random numbers 0 to 1. Tests pass their own. */
  random?: () => number;
}

interface Flight {
  from: Vec3;
  vel: Vec3;
  time: number;
}

type Ending = { title: string; detail: string; winner: TeamSide; rows: FeedbackRow[] };

export class KickSim {
  readonly play: PlayDocument;
  readonly kind: KickKind;
  readonly role: GameRoleId;
  readonly controlledId: string;
  readonly side: TeamSide;
  /** Kicking plays have neither a handoff nor an option. They are here so the scene can treat both sims alike. */
  readonly run = null;
  readonly option = null;
  aimMode: GameAim;

  private readonly control: GameControl;
  private readonly random: () => number;
  private readonly kickTime: number;
  private readonly kickerId: string;
  private time = 0;
  private phase: GamePhase = 'pre-snap';
  private stage: 'setup' | 'air' | 'loose' | 'return' = 'setup';
  private field: FieldSim;
  /** During a return: field z = turn - z, field x = -x. */
  private turn: number | null = null;
  private players: ContactPlayerFrame[] = [];
  private ctrl: Steered | null = null;
  private lunge = new Lunge();
  private aimYaw = 0;
  private aimPitch = -0.05;
  private ball: Vec3 = [0, 0.17, 0];
  private trail: Vec3[] = [];
  private flight: Flight | null = null;
  private loose: { vel: Vec3; since: number } | null = null;
  /** The return team touched the onside kick, so either team can take it anywhere. */
  private muffed = false;
  /** The kicker's choice: power 0 to 1 and direction. */
  private shot: { power: number; yaw: number } | null = null;
  private meterTime = 0;
  private holderId: string | null = null;
  private fielded: { id: string; z: number; time: number } | null = null;
  private fair = false;
  private blockId: string | null = null;
  private pressedAt = -Infinity;
  private kickFacts = { yards: 0, hang: 0 };
  private result: PlayResult | null = null;
  private snapshotState!: GameSnapshot;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor({ play, role, control = 'auto', aimMode = 'mouse', random = Math.random }: KickConfig) {
    const kind = kickKind(play);
    if (!kind) throw new Error(`${play.name} has no kick to play`);
    this.play = play;
    this.kind = kind;
    this.control = control;
    this.aimMode = aimMode;
    this.random = random;
    const everyone = [...play.offense, ...play.defense];
    this.role = everyone.find((t) => t.id === role)?.id ?? defaultRole(play);
    this.controlledId = this.role;
    this.side = play.defense.some((t) => t.id === this.role) ? 'defense' : 'offense';
    this.kickerId = kind === 'punt' ? 'p' : 'k';
    this.kickTime = play.events.find((e) => e.type === 'KICK')!.time;
    this.time = Math.max(0, play.snapTime - GAME.preSnapLead);
    this.field = new FieldSim(play);
    while (this.field.time < this.time - 1e-9) this.field.step(Math.min(DT, this.time - this.field.time), { holder: null });
    const aim = this.target();
    this.ball = [...this.spot];
    this.aimYaw = this.kicks ? Math.atan2(aim.x - this.spot[0], aim.z - this.spot[2]) : this.kicking ? 0 : Math.PI;
    this.refresh();
    this.snapshotState = this.buildSnapshot();
  }

  // ------------------------------------------------------------ outside world

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;
  getSnapshot = (): GameSnapshot => this.snapshotState;
  /** Kicks have no receivers to pick. */
  pickRead(_index: number): void {}

  aim(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || this.aimMode === 'auto') return;
    const yaw = this.aimYaw - dx * GAME.aimYawPerPx;
    this.aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    this.aimPitch = clamp(this.aimPitch - dy * GAME.aimPitchPerPx, GAME.aimPitchMin, GAME.aimPitchMax);
    this.snapshotState = this.buildSnapshot();
  }

  press(): void {
    if (this.phase === 'result') return;
    if (this.waiting) this.shot = { power: this.meter, yaw: this.aimYaw };
    else if (this.phase === 'live') {
      if (this.stage === 'return') this.pressReturn();
      else if (!this.kicks || this.stage !== 'setup') {
        if (this.field.bodies.get(this.role)?.foe && !this.kicking) this.field.breakBlock(this.role);
        this.pressedAt = this.time;
      }
    }
    this.publish();
  }

  private pressReturn(): void {
    if (this.holderId === this.role) return;
    this.takeOver();
    if (!this.kicking) this.field.grabbed = this.blockId;
    else if (this.field.bodies.get(this.role)?.foe) this.field.breakBlock(this.role);
    else this.lunge.start(this.time);
  }

  /** Space: signal a fair catch. */
  give(): void {
    if (!this.canCallFair) return;
    this.fair = true;
    this.publish();
  }

  step(dt: number, move: MoveInput = NO_MOVE): void {
    if (this.phase === 'result') return;
    let left = clamp(Number.isFinite(dt) ? dt : 0, 0, GAME.maxStepSeconds);
    // Nothing moves until the kicker has picked his power.
    if (this.waiting) {
      this.meterTime += left;
      // The bar moves every frame, so the display has to follow.
      this.publish();
      return;
    }
    for (; left > 1e-9 && !this.result; left -= DT) this.advance(Math.min(left, DT), move);
    this.snapshotState = this.buildSnapshot();
  }

  // ---------------------------------------------------------------- who is who

  private get kicking(): boolean {
    return this.side === 'offense';
  }

  /** You are the kicker. */
  private get kicks(): boolean {
    return this.role === this.kickerId;
  }

  /** The kicker and the holder have a job on the ball, so they stay put until it is kicked. */
  private get onTheBall(): boolean {
    return this.stage === 'setup' && (this.kicks || this.role === 'h');
  }

  private get waiting(): boolean {
    return this.kicks && !this.shot;
  }

  private get meter(): number {
    const t = (this.meterTime / METER_SECONDS) % 1;
    return 1 - Math.abs(1 - 2 * t);
  }

  private get armed(): boolean {
    return this.time - this.pressedAt <= GAME.catchArmSeconds;
  }

  get canCallFair(): boolean {
    return this.role === 'ret' && this.stage === 'air' && !this.fair && (this.kind === 'punt' || this.kind === 'kickoff');
  }

  private get goalZ(): number {
    return FIELD.playingLengthYds - ballOnYard(this.play);
  }

  /** Where the ball is kicked from. */
  private get spot(): Vec3 {
    return this.kind === 'punt' || this.kind === 'field-goal' ? playBallAt(this.play, this.kickTime).position : [0, 0.17, 0];
  }

  /** What the kick is aimed at when nobody steers it. */
  private target(): { x: number; z: number } {
    if (this.kind === 'field-goal') return { x: 0, z: this.goalZ + FIELD.endZoneDepthYds };
    const [x, z] = this.play.defense.find((t) => t.id === 'ret')!.startPos;
    return { x, z };
  }

  private find(id: string | null): ContactPlayerFrame | undefined {
    return this.players.find((p) => p.id === id);
  }

  // ------------------------------------------------------------------ one step

  private advance(dt: number, move: MoveInput): void {
    this.time += dt;
    if (this.phase === 'pre-snap' && this.time >= this.play.snapTime) {
      this.phase = 'live';
      if (this.control === 'wasd' && !this.onTheBall) this.takeOver();
      this.publish();
    }
    if (this.phase === 'live') {
      const keys = move.forward || move.back || move.left || move.right;
      if (keys && !this.onTheBall) this.takeOver();
      if (this.ctrl) this.moveYou(dt, move);
    }
    this.send();
    const you = this.ctrl && this.flip(this.ctrl.x, this.ctrl.z);
    this.field.step(dt, { holder: this.stage === 'return' ? this.holderId : null }, you && { id: this.role, x: you[0], z: you[1] });
    const body = this.field.bodies.get(this.role);
    if (this.ctrl && body) [this.ctrl.x, this.ctrl.z] = this.flip(body.x, body.z);
    this.refresh();
    if (this.phase === 'live') this.moveBall(dt);
    if (this.stage === 'return' && !this.result) this.checkReturn();
    this.updateBlock();
    if (this.aimMode === 'auto' && this.phase === 'live') this.turnView(dt);
  }

  private takeOver(): void {
    const me = this.find(this.role);
    if (!this.ctrl && me) this.ctrl = { x: me.x, z: me.z, vx: 0, vz: 0 };
  }

  private moveYou(dt: number, move: MoveInput): void {
    const ctrl = this.ctrl!;
    const me = this.find(this.role)!;
    const others = this.players.filter((p) => p.id !== this.role);
    const tackling = this.kicking && this.stage === 'return';
    if (tackling && !me.engagedWith && this.lunge.drive(ctrl, this.find(this.holderId), this.time, dt)) return;
    const carrying = this.holderId === this.role;
    const stuck = me.engagedWith && !this.field.grabbed;
    const speed = stuck ? RUSH_SPEED : carrying ? GAME.carrierSpeedYds : Math.max(GAME.receiverSpeedYds, topSpeed(me.label)) * this.lunge.pace(this.time);
    steer(ctrl, move, this.steerYaw, speed, dt, others, { ...MOVE_BOUNDS, minZ: -ballOnYard(this.play) - 9, maxZ: this.goalZ + 9 });
  }

  /** Automatic aim turns the view with the ball, so a return keeps W pointing up the field. */
  private get steerYaw(): number {
    return this.aimMode === 'auto' && !this.kicking && this.stage === 'return' ? Math.PI : this.aimYaw;
  }

  /** Between the drawn play and the return, some players leave the script and go to the ball. */
  private send(): void {
    const { sentTo } = this.field;
    sentTo.clear();
    if (this.stage === 'return' || this.stage === 'setup' || this.kind === 'field-goal') return;
    const at = this.stage === 'air' ? this.landing() : { x: this.ball[0], z: this.ball[2] };
    const nearest = (side: TeamSide, count: number) =>
      this.players
        .filter((p) => p.side === side && p.id !== (this.ctrl ? this.role : null))
        .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))
        .slice(0, count);
    if (this.stage === 'air' && this.kind !== 'onside') {
      if (!this.ctrl || this.role !== 'ret') sentTo.set('ret', at);
      return;
    }
    // The return team lets an onside kick come to them.
    for (const p of [...(this.stage === 'air' ? [] : nearest('defense', 3)), ...nearest('offense', 4)]) sentTo.set(p.id, at);
  }

  private refresh(): void {
    this.players = this.field.frames().map((p): ContactPlayerFrame => {
      if (this.turn === null) return p;
      const [x, z] = this.flip(p.x, p.z);
      return { ...p, x, z, yaw: p.yaw + Math.PI, side: p.side === 'offense' ? 'defense' : 'offense' };
    });
    const me = this.find(this.role);
    if (!me || !this.ctrl || this.field.grabbed || me.engagedWith || me.down) return;
    const speed = Math.hypot(this.ctrl.vx, this.ctrl.vz);
    me.speedYds = speed;
    me.yaw = speed > 0.05 ? Math.atan2(this.ctrl.vx, this.ctrl.vz) : this.aimYaw;
  }

  /** Between the field and the turned field of a return. It is its own inverse. */
  private flip(x: number, z: number): [number, number] {
    return this.turn === null ? [x, z] : [-x, this.turn - z];
  }

  // ------------------------------------------------------------------ the ball

  private moveBall(dt: number): void {
    if (this.stage === 'setup') {
      this.ball = this.kind === 'kickoff' || this.kind === 'onside' ? [0, 0.17, 0] : playBallAt(this.play, this.time).position;
      // A rusher can also get there before the kick is away.
      if (this.time >= this.kickTime) this.kick();
      return;
    }
    if (this.stage === 'return') {
      const him = this.find(this.holderId);
      if (him) this.ball = [him.x - Math.cos(him.yaw) * 0.38, 1.25, him.z + Math.sin(him.yaw) * 0.38];
      return;
    }
    if (this.stage === 'air') this.fly();
    else this.roll(dt);
    if (this.result || this.holderId) return;
    this.trail.push([ydToM(this.ball[0]), ydToM(this.ball[1]), ydToM(this.ball[2])]);
    if (this.trail.length > GAME.trailMax) this.trail.shift();
  }

  private kick(): void {
    const spec = KICKS[this.kind];
    const from: Vec3 = [...this.spot];
    const at = this.target();
    let yaw = Math.atan2(at.x - from[0], at.z - from[2]);
    let power = (spec.sweet[0] + spec.sweet[1]) / 2;
    if (this.shot) {
      ({ yaw, power } = this.shot);
      // Too much leg and the ball hooks or slices.
      const over = Math.max(0, power - spec.sweet[1]) / (1 - spec.sweet[1]);
      yaw += over * (this.random() < 0.5 ? -1 : 1) * 0.16;
    } else if (this.kind !== 'onside') {
      const spread = this.kind === 'field-goal' ? 0.03 : 0.1;
      yaw += (this.random() - 0.5) * spread;
      power += (this.random() - 0.5) * 0.08;
    }
    const yards = Math.max(4, spec.yards * power);
    const hang = spec.hang * Math.max(0.35, power);
    this.flight = {
      from,
      time: this.time,
      // Comes down to the turf after `hang` seconds.
      vel: [(Math.sin(yaw) * yards) / hang, (GRAVITY * hang) / 2 - from[1] / hang, (Math.cos(yaw) * yards) / hang],
    };
    this.kickFacts = { yards: Math.cos(yaw) * yards + from[2], hang };
    this.ball = from;
    this.trail = [];
    this.stage = 'air';
    this.publish();
  }

  private at(t: number): Vec3 {
    const { from, vel } = this.flight!;
    return [from[0] + vel[0] * t, from[1] + vel[1] * t - (GRAVITY * t * t) / 2, from[2] + vel[2] * t];
  }

  /** Where the ball comes down to somebody's hands. */
  private landing(): { x: number; z: number; time: number } {
    const { from, vel, time } = this.flight!;
    const t = (vel[1] + Math.sqrt(Math.max(0, vel[1] * vel[1] - 2 * GRAVITY * (1.3 - from[1])))) / GRAVITY;
    const [x, , z] = this.at(t);
    return { x, z, time: time + t };
  }

  private fly(): void {
    const { vel, from, time } = this.flight!;
    const t = this.time - time;
    this.ball = this.at(t);
    const [x, y, z] = this.ball;

    const me = this.find(this.role)!;
    const near = Math.hypot(me.x - x, me.z - z);
    if (!this.kicking && this.armed && t < 0.8 && near <= BLOCK_REACH && y <= BLOCK_HEIGHT && (this.kind === 'punt' || this.kind === 'field-goal')) {
      this.end({ title: 'Blocked!', detail: 'You got a hand on the kick.', winner: 'defense', rows: [{ label: 'Your play', value: 'You blocked the kick', grade: 'good' }] });
      return;
    }

    if (this.kind === 'field-goal') {
      const goal = this.goalZ + FIELD.endZoneDepthYds;
      if (z >= goal || y <= 0) {
        const cross = (goal - from[2]) / vel[2];
        const [cx, cy] = z >= goal ? this.at(cross) : [x, 0];
        this.fieldGoal(cx, cy, goal - from[2], z >= goal);
      }
      return;
    }

    if (y <= 2 && vel[1] - GRAVITY * t < 0) {
      // You have to click for the catch. The simulated returner always gets it.
      const catcher = this.players
        .filter((p) => p.side === 'defense' && (p.id === this.role ? this.armed : p.id === 'ret'))
        .map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) }))
        .filter(({ p, d }) => d <= (p.id === this.role ? CATCH_REACH : 1.1))
        .sort((a, b) => a.d - b.d)[0]?.p;
      if (catcher) {
        this.takeBall(catcher, true);
        return;
      }
    }
    if (y <= 0.17) {
      this.ball[1] = 0.17;
      // A football bounces low and slows down fast.
      const bounce = this.kind === 'onside' ? 0.62 : 0.4;
      this.loose = { vel: [vel[0] * bounce, Math.abs(vel[1] - GRAVITY * t) * 0.4, vel[2] * bounce], since: this.time };
      this.stage = 'loose';
      this.publish();
    }
    this.checkDead();
  }

  private roll(dt: number): void {
    const { vel, since } = this.loose!;
    vel[1] -= GRAVITY * dt;
    this.ball = [this.ball[0] + vel[0] * dt, this.ball[1] + vel[1] * dt, this.ball[2] + vel[2] * dt];
    if (this.ball[1] <= 0.17) {
      this.ball[1] = 0.17;
      vel[1] = vel[1] < -1.5 ? -vel[1] * 0.45 : 0;
      const k = Math.exp(-2.2 * dt);
      vel[0] *= k;
      vel[2] *= k;
    }
    const [x, y, z] = this.ball;
    const taker = this.players
      .filter((p) => p.side === 'defense' || this.kind === 'punt' || this.muffed || z >= KICKOFF_LEGAL_YDS)
      .map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) - (p.id === this.role && this.armed ? 0.8 : 0) }))
      .filter(({ d }) => d <= 0.8 && y < 1.6)
      .sort((a, b) => a.d - b.d)[0]?.p;
    if (taker) {
      this.takeBall(taker, false);
      return;
    }
    this.checkDead();
    if (!this.result && this.time > since + LOOSE_SECONDS) this.spotted('The ball rolled dead', z, 'The ball stopped and nobody picked it up.');
  }

  /** Out of bounds, or into the end zone. */
  private checkDead(): void {
    const [x, , z] = this.ball;
    if (this.result) return;
    if (Math.abs(x) >= FIELD.halfWidthYds) {
      if (this.kind === 'punt') this.spotted('Out of bounds', z, 'The ball is spotted where it went out.');
      else if (this.kind === 'onside') this.recovered('defense', z, 'The kick went out of bounds.');
      else this.spotted('Out of bounds', this.goalZ - 35, 'A kickoff that goes out of bounds gives the return team the ball at the 35.');
    } else if (this.stage === 'loose' && z >= this.goalZ) this.touchback('The ball reached the end zone.');
  }

  // --------------------------------------------------------------- the return

  /** Somebody has the ball. */
  private takeBall(p: ContactPlayerFrame, caught: boolean): void {
    const you = p.id === this.role;
    const who = you ? 'You' : p.label;
    if (this.kind === 'onside') {
      if (!this.muffed && p.side === 'defense' && !you) {
        this.muffed = true;
        const [low, high] = KICKS.onside.sweet;
        const good = !this.shot || (this.shot.power >= low && this.shot.power <= high);
        if (this.random() < (good ? MUFF.good : MUFF.other)) {
          // It bounces off him and up in the air, back toward the kicking team.
          this.loose = { vel: [(this.random() - 0.5) * 4, 8, -2.5], since: this.time };
          this.ball[1] = 1.7;
          this.stage = 'loose';
          this.publish();
          return;
        }
      }
      this.recovered(p.side, p.z, `${who} ${caught ? 'caught' : 'fell on'} it.`, you);
      return;
    }
    if (p.side === 'offense') {
      if (this.kind === 'punt') this.spotted('Downed', p.z, `${who} stopped the ball before it could roll away.`, you);
      else this.recovered('offense', p.z, `${who} got to the kickoff first.`, you);
      return;
    }
    const pressure = Math.min(...this.players.filter((o) => o.side === 'offense').map((o) => Math.hypot(o.x - p.x, o.z - p.z)));
    if (!you && p.z >= this.goalZ) {
      this.touchback(`${who} caught it in the end zone and took a knee.`);
      return;
    }
    if (caught && (you ? this.fair : this.kind === 'punt' && pressure < 5)) {
      this.spotted('Fair catch', p.z, you ? 'You waved for it, so nobody could hit you.' : `${who} had no room to run.`, you);
      return;
    }
    this.startReturn(p);
  }

  /** Turn the field around and let the contact simulation play out the return. */
  private startReturn(carrier: ContactPlayerFrame): void {
    const turn = carrier.z + 5;
    const still = (side: TeamSide) =>
      this.players
        .filter((p) => p.side === side)
        .map((p) => ({ ...[...this.play.offense, ...this.play.defense].find((t) => t.id === p.id)!, startPos: [-p.x, turn - p.z] as [number, number], segments: [] }));
    const returning: PlayDocument = {
      ...this.play,
      id: `${this.play.id}-return`,
      unit: 'offense',
      snapTime: 0,
      events: [],
      offense: still('defense').map((t) => ({ ...t, side: 'offense' as const })),
      defense: still('offense').map((t) => ({ ...t, side: 'defense' as const })),
    };
    const before = this.field.bodies;
    this.field = new FieldSim(returning);
    for (const [id, body] of this.field.bodies) {
      const was = before.get(id)!;
      body.vx = -was.vx;
      body.vz = -was.vz;
      body.yaw = was.yaw + Math.PI;
      body.free = false;
    }
    this.turn = turn;
    this.stage = 'return';
    this.holderId = carrier.id;
    this.fielded = { id: carrier.id, z: carrier.z, time: this.time };
    this.pressedAt = -Infinity;
    this.publish();
  }

  private checkReturn(): void {
    const him = this.find(this.holderId)!;
    const { tackle } = this.field;
    const { z: from, time } = this.fielded!;
    const yards = Math.round(from - him.z);
    const you = him.id === this.role;
    const ran: FeedbackRow = { label: 'Return', value: `${yards} yd`, grade: yards >= 10 === !this.kicking ? 'good' : 'ok' };
    if (him.z <= -ballOnYard(this.play)) {
      this.end({ title: 'Touchdown!', detail: `${you ? 'You' : him.label} ran the kick all the way back.`, winner: 'defense', rows: [ran] });
    } else if (tackle) {
      const by = this.find(tackle.by)!;
      const yours = by.id === this.role;
      const detail = `${yours ? 'You' : by.label} made the tackle.`;
      if (him.z >= this.goalZ) this.touchback(detail);
      else this.spotted(`${yards} yd return`, him.z, detail, yours, [ran]);
    } else if (Math.abs(him.x) >= MOVE_BOUNDS.maxAbsX) {
      this.spotted(`${yards} yd return`, him.z, `${you ? 'You' : him.label} went out of bounds.`, false, [ran]);
    } else if (this.time > time + GAME.runSeconds) this.spotted(`${yards} yd return`, him.z, 'The play ran out of time.', false, [ran]);
  }

  private updateBlock(): void {
    const { grabbed } = this.field;
    const id = this.blocking ? grabbed ?? this.field.blockable(this.role) : null;
    if (id === this.blockId && !!grabbed === this.snapshotState.blockLocked) return;
    this.blockId = id;
    this.publish();
  }

  /** A teammate has the ball, so you block for him. */
  private get blocking(): boolean {
    return this.stage === 'return' && !this.kicking && this.holderId !== this.role && this.phase === 'live';
  }

  // ------------------------------------------------------------------- results

  private get hangRow(): FeedbackRow {
    return { label: 'Kick', value: `${Math.round(this.kickFacts.yards)} yd, ${this.kickFacts.hang.toFixed(1)} s in the air`, grade: 'none' };
  }

  /** The return team starts its drive at this z. */
  private spotted(title: string, z: number, detail: string, yours = false, rows: FeedbackRow[] = []): void {
    // Yards from the return team's own goal line.
    const start = clamp(Math.round(this.goalZ - z), 1, 99);
    const line = start === 50 ? 'the 50' : start < 50 ? `their own ${start}` : `the kicking team's ${100 - start}`;
    // A good kickoff pins them inside the 28. A good punt moves the ball 38 yards.
    const bar = this.kind === 'punt' ? this.goalZ - 38 : 28;
    const winner: TeamSide = start <= bar ? 'offense' : 'defense';
    this.end({
      title,
      detail,
      winner,
      rows: [
        ...(yours ? [{ label: 'Your play', value: detail.replace(/\.$/, ''), grade: 'good' as const }] : []),
        ...rows,
        { label: 'Return team starts at', value: line[0].toUpperCase() + line.slice(1), grade: winner === this.side ? 'good' : 'bad' },
        this.hangRow,
      ],
    });
  }

  private touchback(detail: string): void {
    const start = this.kind === 'punt' ? 20 : 25;
    this.spotted('Touchback', this.goalZ - start, detail);
  }

  private recovered(side: TeamSide, z: number, detail: string, yours = false): void {
    const title = side === 'offense' ? 'Kicking team keeps the ball!' : 'Return team has the ball';
    this.end({
      title,
      detail,
      winner: side,
      rows: [
        ...(yours ? [{ label: 'Your play', value: 'You got the ball', grade: 'good' as const }] : []),
        { label: 'Recovered', value: `${Math.round(z)} yd from the kick`, grade: 'none' },
      ],
    });
  }

  private fieldGoal(x: number, y: number, yards: number, reached: boolean): void {
    const half = FIELD.goalPostWidthYds / 2;
    const long = reached && y >= FIELD.goalPostCrossbarYds;
    const good = long && Math.abs(x) <= half;
    // Facing the posts, +X is on the left.
    const miss = !long ? 'Short' : x > 0 ? 'Wide left' : 'Wide right';
    this.end({
      title: good ? "It's good!" : `No good, ${miss.toLowerCase()}`,
      detail: good ? 'Three points.' : long ? `The ball missed the post by ${(Math.abs(x) - half).toFixed(1)} yards.` : 'The ball did not clear the crossbar.',
      winner: good ? 'offense' : 'defense',
      rows: [
        { label: 'Distance', value: `${Math.round(yards)} yd`, grade: 'none' },
        ...(this.shot ? [this.powerRow(this.shot.power)] : []),
      ],
    });
  }

  private powerRow(power: number): FeedbackRow {
    const [low, high] = KICKS[this.kind].sweet;
    return power < low
      ? { label: 'Power', value: 'Too soft', grade: 'bad' }
      : power > high ? { label: 'Power', value: 'Too hard, so it curved', grade: 'bad' } : { label: 'Power', value: 'In the gold', grade: 'good' };
  }

  private end({ title, detail, winner, rows }: Ending): void {
    if (this.result) return;
    const shot = this.shot && this.kind !== 'field-goal' ? [this.powerRow(this.shot.power)] : [];
    this.result = { title, detail, good: winner === this.side, rows: [...rows, ...shot] };
    this.phase = 'result';
    this.publish();
  }

  // ------------------------------------------------------------------ the view

  /** Automatic aim: watch the ball, or the way up the field when your team has it. */
  private turnView(dt: number): void {
    const me = this.find(this.role)!;
    if (this.kicks && this.stage === 'setup') return;
    const up = this.stage === 'return' && !this.kicking;
    const at: Vec3 = up ? [me.x, 1, me.z - 10] : this.ball;
    const dist = Math.hypot(at[0] - me.x, at[2] - me.z);
    if (dist < 0.5) return;
    const k = 1 - Math.exp(-GAME.autoTurnPerSecond * dt);
    const turn = Math.atan2(at[0] - me.x, at[2] - me.z) - this.aimYaw;
    const yaw = this.aimYaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    this.aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    // Not all the way up at a high kick, or the ring on the grass is out of view.
    const pitch = clamp(Math.atan2(at[1] - 2, dist), GAME.aimPitchMin, 0.12);
    this.aimPitch += (pitch - this.aimPitch) * k;
  }

  /** One sentence for the menu. */
  get goal(): string {
    if (this.kicks) return this.kind === 'onside' ? 'Kick it just past ten yards so your team can get it back.' : 'Aim, then click while the bar is in the gold.';
    if (this.role === 'h') return 'Catch the snap and hold the ball for the kicker.';
    if (this.role === 'ret' && this.kind !== 'onside' && this.kind !== 'field-goal') return 'Get under the ball, catch it and run it back.';
    if (this.kind === 'onside') return 'Get to the ball first.';
    if (this.kicking) return this.kind === 'field-goal' ? 'Hold your block until the kick is away.' : 'Run down the field and tackle the returner.';
    return this.kind === 'field-goal' ? 'Get through and block the kick.' : this.kind === 'punt' ? 'Rush the punter, then block for the return.' : 'Block for the returner.';
  }

  /** What you can do right now: a sentence, and the keys that do something. */
  prompt(): { text: string; keys: [string, string][] } {
    const { stage, kind } = this;
    const move: [string, string] = ['WASD', 'Move'];
    if (this.phase === 'result') return { text: '', keys: [] };
    if (this.waiting) return { text: 'Aim at your target', keys: [['Click', 'Kick when the bar is in the gold']] };
    if (this.phase === 'pre-snap') return { text: this.goal, keys: [] };
    if (stage === 'return') {
      if (this.holderId === this.role) return { text: 'You have the ball', keys: [['WASD', 'Run']] };
      if (!this.kicking) {
        if (this.field.grabbed) return { text: 'Blocking', keys: [['WASD', 'Drive him back']] };
        return { text: 'Block for the returner', keys: this.blockId ? [['Click', 'Block him'], move] : [move] };
      }
      if (this.field.bodies.get(this.role)?.foe) return { text: 'You are blocked', keys: [['Click', 'Click fast to get free']] };
      return { text: 'Tackle the returner', keys: [['Click', 'Dive at him'], move] };
    }
    if (this.onTheBall) return { text: this.kicks ? 'Kicking' : 'Hold the ball for the kicker', keys: [] };
    if (kind === 'field-goal' || (kind === 'punt' && stage === 'setup')) {
      if (this.kicking) return { text: 'Protect the kicker', keys: [] };
      return this.field.bodies.get(this.role)?.foe
        ? { text: 'You are blocked', keys: [['Click', 'Click fast to get free']] }
        : { text: '', keys: [['Click', 'Jump to block the kick'], move] };
    }
    if (kind === 'onside' || stage === 'loose') return { text: 'Loose ball', keys: [['Click', 'Grab it'], move] };
    if (this.role === 'ret') {
      if (this.fair) return { text: 'Fair catch called', keys: [['Click', 'Catch it']] };
      return { text: 'Get to the ring', keys: [['Click', 'Catch it'], ['Space', 'Fair catch'], move] };
    }
    return { text: this.kicking ? 'Run to the returner' : 'Get ready to block', keys: [move] };
  }

  private publish(): void {
    this.snapshotState = this.buildSnapshot();
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  private buildSnapshot(): GameSnapshot {
    const landing = this.stage === 'air' && this.kind !== 'field-goal' ? this.landing() : null;
    return {
      time: this.time,
      snapTime: this.play.snapTime,
      phase: this.phase,
      players: this.players,
      controlledId: this.role,
      holderId: this.stage === 'return' ? this.holderId : null,
      blocking: this.blocking,
      blockId: this.blockId,
      blockLocked: this.field.grabbed !== null,
      option: null,
      role: this.role,
      ball: {
        state: this.stage === 'air' || this.stage === 'loose' ? 'air' : 'held',
        x: this.ball[0],
        yYds: this.ball[1],
        z: this.ball[2],
        trailM: this.trail,
      },
      aimYaw: this.aimYaw,
      aimPitch: this.aimPitch,
      targetId: null,
      targetLabel: null,
      catchArmed: this.armed,
      marker: this.phase === 'live' && landing ? landing : null,
      blocked: !this.field.grabbed && !!this.field.bodies.get(this.role)?.foe,
      meter: this.waiting ? { value: this.meter, sweet: KICKS[this.kind].sweet } : null,
      result: this.result,
    };
  }
}
