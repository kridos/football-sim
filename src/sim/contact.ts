import { manAssignments, manSpot, type ManSpec } from '../data/manCoverages';
import { isEligibleReceiver, playReads } from '../data/reads';
import { playUnit, type PlayDocument } from '../types/play';
import { evaluatePlayAtTime, evaluatePlayerAtTime, type PlayFrame, type PlayerFrame } from './evaluate';
import { FIELD, clamp, lerp } from './units';

/**
 * What the 22 players really do, as opposed to what is drawn on the play.
 *
 * The offense runs its scripted routes. Everyone else reacts, step by step:
 *  - man defenders follow the player they cover, wherever he goes
 *  - zone defenders drop to their spot, then pick up receivers who enter it
 *  - rushers go after the quarterback
 *  - once a runner or receiver has the ball, every defender goes after him
 *  - blockers pick a defender, get between him and the ball, and hold on
 *  - once somebody is running with the ball, all his teammates block for him
 *
 * Play mode steps a FieldSim live. The Studio replays one from the start and
 * stores every step (cached per play), so scrubbing back gives the same picture.
 * Kicking plays stay on their scripted paths and only make contact.
 */

const DT = 1 / 30;
/** Closest a blocker and a defender get, center to center, in yards. */
export const BLOCK_DISTANCE = 0.95;
const QB_DISTANCE = 0.8;
/** Players this close to the contact distance count as engaged. */
const ENGAGE_SLACK = 0.12;
/** How fast an engaged player can still work toward his goal (yards per second). */
export const RUSH_SPEED = 1.6;
const ANCHOR_SPEED = 3;
const RECOVER_SPEED = 8;
/** A free pass blocker slides over to a rusher this close (yards), at this speed (yards per second). */
const SLIDE_REACH = 4;
const SLIDE_SPEED = 6.5;
/** How far ahead a pass blocker reads the rush, in seconds. */
const INTERCEPT_SECONDS = 1;
/** Share of each push taken by the blocker. The rest moves the defender. */
const BLOCKER_GIVE = 0.35;
/** Pass blockers give ground so the pocket slowly closes. */
const PASS_BLOCKER_GIVE = 0.7;
/** A defender gets off a block after this long, and cannot be blocked again for SHED_SECONDS. */
const HOLD_RUN = 2.2;
const HOLD_PASS = 3.4;
const SHED_SECONDS = 1;
/** Seconds each click takes off the block you are stuck in. */
const SHED_CLICK = 0.7;

/** How close a defender must be for the player you control to grab him, and how fast you then drive him. */
const GRAB_REACH = 3;
/** Your hold stretches this far, so his momentum does not break it at once. */
const GRAB_SLACK = 0.7;
const LUNGE_SPEED = 9;
const DRIVE_SPEED = 2.4;

const TACKLE_DISTANCE = 0.95;
const RUNNER_SPEED = 7.6;
const DEFENDER_ACCEL = 24;
/** Seconds a man defender is behind his receiver's moves. This is what makes a sharp break work. */
const MAN_LAG = 0.12;
const PASS_SPEED = 26;
/** Farther apart than this at the exchange, the quarterback pitches instead of handing off. */
const PITCH_GAP = 3;

const isLineman = (label: string): boolean => /^(LT|LG|C|RG|RT)$/.test(label);

type Group = 'DL' | 'LB' | 'S' | 'CB';
const TOP_SPEED: Record<Group, number> = { DL: 5.2, LB: 7, S: 8.2, CB: 8.4 };
/** Seconds after the snap before a defender knows it is a run. */
const READ_RUN: Record<Group, number> = { DL: 0.1, LB: 0.5, S: 0.6, CB: 0.8 };

function groupOf(label: string): Group {
  if (/^(DE|DT|NT)/.test(label)) return 'DL';
  if (/^(FS|SS)/.test(label)) return 'S';
  return /^CB/.test(label) ? 'CB' : 'LB';
}

/** Top speed of a defender or a man on a kicking team, by position. */
export const topSpeed = (label: string): number => TOP_SPEED[groupOf(label)];

export interface ContactPlayerFrame extends PlayerFrame {
  /** The opponent this player is locked up with, if any. */
  engagedWith: string | null;
  /** Moving backward while facing the play. */
  backpedal: boolean;
  /** On the ground: the tackled ball carrier and the man who brought him down. */
  down: boolean;
}

/** Defenders in zone turn and run above this speed (yards per second). */
const BACKPEDAL_MAX = 6.5;

/** Pass blockers, the quarterback and zone defenders retreat without turning their backs. */
function backpedals(p: PlayerFrame): boolean {
  const downfield = Math.cos(p.yaw);
  if (p.segmentType === 'block' || p.segmentType === 'dropback') return downfield < -0.3;
  return p.segmentType === 'zone' && p.side === 'defense' && p.speedYds < BACKPEDAL_MAX && downfield > 0.3;
}

interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  backpedal: boolean;
  foe: string | null;
  /** On his scripted route, not displaced by contact. */
  free: boolean;
  /** Seconds on the current block, and when a defender who got off one can be blocked again. */
  held: number;
  shedUntil: number;
}

export interface BallInfo {
  /** Who has the ball. Null while it is in the air. */
  holder: string | null;
  /** Where and when a pass comes down, and who it is meant for. */
  pass?: { x: number; z: number; time: number; thrown: number; target: string | null } | null;
  /** The quarterback can be sacked. Off in the Studio, where he always gets the pass away. */
  sack?: boolean;
  /** The quarterback pulled the ball and is running with it himself. */
  keep?: boolean;
}

/** What the play asks of a defender. */
export type Job =
  | { kind: 'man'; covers: string }
  | { kind: 'zone'; x: number; z: number }
  | { kind: 'rush' };

/** The handoff or pitch on a run: who gets it and when. Null for plays that throw. */
export interface RunPlan {
  to: string;
  start: number;
  end: number;
  /** Yards between the quarterback and the runner at the exchange. */
  gap: number;
}

const runCache = new WeakMap<PlayDocument, RunPlan | null>();

/** When and where the quarterback and one of these players meet. */
function mesh(play: PlayDocument, ids: string[]): RunPlan | null {
  let plan: RunPlan | null = null;
  for (let t = play.snapTime + 0.15; t <= play.snapTime + 1.4; t += 0.05) {
    const qb = evaluatePlayerAtTime(play, 'qb', t)!;
    for (const id of ids) {
      const p = evaluatePlayerAtTime(play, id, t);
      const gap = p ? Math.hypot(p.x - qb.x, p.z - qb.z) : Infinity;
      if (gap < (plan?.gap ?? Infinity)) plan = { to: id, start: t, end: 0, gap };
    }
  }
  if (!plan) return null;
  // Nobody comes close: it is a pitch, thrown once the quarterback has drawn the defense.
  if (plan.gap > PITCH_GAP) plan.start = play.snapTime + 1.2;
  plan.end = plan.start + exchangeSeconds(plan.gap);
  return plan;
}

/** How long a handoff or pitch over this distance (yards) takes. */
export const exchangeSeconds = (gap: number): number => clamp(gap / 14, 0.12, 0.5);

export function runPlan(play: PlayDocument): RunPlan | null {
  const cached = runCache.get(play);
  if (cached !== undefined) return cached;
  let plan: RunPlan | null = null;
  const throws = play.events.some((e) => e.type === 'PASS_RELEASE' || e.type === 'KICK');
  if (!throws && playUnit(play) !== 'special' && play.offense.some((t) => t.id === 'qb')) {
    const primary = playReads(play).find((id) => play.offense.some((t) => t.id === id));
    plan = mesh(play, primary ? [primary] : ['rb', 'wr1', 'wr2', 'wr3']);
  }
  runCache.set(play, plan);
  return plan;
}

/**
 * A play where the quarterback decides after the snap, by reading one defender.
 *  - 'rpo': hand off, or keep it and throw. If the key steps up, the throw behind him is open.
 *  - 'option': pitch, or keep it and run. If the key comes at the quarterback, the pitch is open.
 */
export interface OptionPlan {
  kind: 'rpo' | 'option';
  run: RunPlan;
  /** The defender to read. */
  key: string;
}

const optionCache = new WeakMap<PlayDocument, OptionPlan | null>();

export function optionPlan(play: PlayDocument): OptionPlan | null {
  const cached = optionCache.get(play);
  if (cached !== undefined) return cached;
  const has = (id: string) => play.offense.some((t) => t.id === id);
  const nearest = (group: Group, x: number, z: number): string | undefined =>
    evaluatePlayAtTime(play, play.snapTime)
      .players.filter((p) => p.side === 'defense' && groupOf(p.label) === group)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]?.id;
  let plan: OptionPlan | null = null;
  if (play.category === 'rpo' && has('qb') && has('rb')) {
    const run = mesh(play, ['rb']);
    const target = playReads(play).find((id) => id !== 'rb' && has(id));
    const spot = target && evaluatePlayerAtTime(play, target, play.snapTime + 1.2);
    const key = spot && nearest('LB', spot.x, spot.z);
    if (run && run.gap <= PITCH_GAP && key) plan = { kind: 'rpo', run, key };
  } else {
    const run = runPlan(play);
    const qb = run && run.gap > PITCH_GAP ? evaluatePlayerAtTime(play, 'qb', run.start) : undefined;
    const key = qb && nearest('DL', qb.x, 0.8);
    if (run && key) plan = { kind: 'option', run, key };
  }
  optionCache.set(play, plan);
  return plan;
}

/**
 * What the key defender does when nobody says otherwise (the Studio). With one deep safety the
 * defense has a man to spare near the line, so he attacks. With two deep, he plays it safe.
 */
const attacksByDefault = (play: PlayDocument): boolean => play.coverageTag !== 'Cover 2' && play.coverageTag !== 'Cover 4';

export class FieldSim {
  readonly bodies = new Map<string, Body>();
  time = 0;
  /** Set once the ball carrier is tackled. */
  tackle: { carrier: string; by: string } | null = null;

  private readonly play: PlayDocument;
  private readonly run: RunPlan | null;
  private readonly option: OptionPlan | null;
  /** On an option: the defender being read attacks, instead of holding back. */
  readonly attacks: boolean;
  private keep = false;
  private keptAt = Infinity;
  /** Kicking plays: everybody follows the script. */
  private readonly scripted: boolean;
  private readonly passBlocking: boolean;
  private readonly man: Map<string, ManSpec>;
  private readonly targets = new Map<string, string>();
  private script: PlayerFrame[];
  private readonly defenders: Set<string>;
  private readonly groups = new Map<string, Group>();
  private holder: string | null = null;
  private heldSince = 0;
  private running: string | null = null;
  /** A runner or receiver has the ball, so everyone else on offense blocks. */
  private openField = false;
  /** The defender the player you control is blocking. */
  grabbed: string | null = null;
  /** Kicking plays: players who leave the script and run to a spot, such as where the ball comes down. */
  readonly sentTo = new Map<string, { x: number; z: number }>();

  constructor(play: PlayDocument, attacks = attacksByDefault(play)) {
    this.play = play;
    this.option = optionPlan(play);
    this.attacks = attacks;
    this.run = runPlan(play);
    this.scripted = playUnit(play) === 'special';
    // Run and screen blockers fire out at a man. Pass blockers set up in front of the quarterback.
    this.passBlocking = !this.run && play.category !== 'run' && play.category !== 'screen' && play.category !== 'rpo';
    this.defenders = new Set(play.defense.map((t) => t.id));
    this.man = this.scripted ? new Map() : manAssignments(play);
    this.script = evaluatePlayAtTime(play, 0).players;
    for (const p of this.script) {
      this.groups.set(p.id, groupOf(p.label));
      this.bodies.set(p.id, {
        x: p.x, z: p.z, vx: 0, vz: 0, yaw: p.yaw, backpedal: false, foe: null, free: true, held: 0, shedUntil: -1,
      });
    }
  }

  /** Advance one step. `moved` is a player somebody else is steering (WASD). */
  step(dt: number, ball: BallInfo, moved?: { id: string; x: number; z: number } | null): void {
    this.time += dt;
    const t = this.time;
    const players = evaluatePlayAtTime(this.play, t).players;
    this.script = players;
    const before = new Map([...this.bodies].map(([id, b]) => [id, [b.x, b.z]] as const));
    if (ball.holder !== this.holder) {
      this.holder = ball.holder;
      this.heldSince = t;
      this.running = null;
    }

    this.keep = !!ball.keep && ball.holder === 'qb';
    this.keptAt = this.keep ? Math.min(this.keptAt, t) : Infinity;
    const live = t >= this.play.snapTime;
    if (live && !this.scripted && !this.passBlocking && this.targets.size === 0) this.assignBlocks(players);
    this.openField = live && !this.scripted && !!this.holder && (this.holder !== 'qb' || this.keep) && t - this.heldSince > 0.15;
    if (this.openField && !this.tackle) this.blockForRunner(players, moved?.id);
    const slides = live && this.passBlocking && !this.tackle ? this.pickRushers(players) : null;

    for (const p of players) {
      const body = this.bodies.get(p.id)!;
      if (this.tackle) this.coast(body, dt);
      else if (moved?.id === p.id) {
        this.moveUser(body, moved, dt);
      } else if (p.side === 'defense' && !this.scripted) this.moveDefender(p, body, dt, ball, live);
      else if (this.sentTo.has(p.id)) this.moveTo(body, this.sentTo.get(p.id)!, topSpeed(p.label), dt);
      else if (slides?.has(p.id)) this.moveTo(body, slides.get(p.id)!, SLIDE_SPEED, dt);
      else if (this.carries(p, body)) this.runWithBall(p, body, dt);
      else if (!live || !this.blockTarget(p, body, dt)) this.followScript(p, body, dt);
    }
    if (live && !this.tackle) this.contact(players, dt, ball, moved?.id);

    for (const p of players) {
      const body = this.bodies.get(p.id)!;
      const [x, z] = before.get(p.id)!;
      if (dt > 0) {
        body.vx = (body.x - x) / dt;
        body.vz = (body.z - z) / dt;
      }
      this.face(p, body, dt);
    }
    if (live && !this.scripted && !this.tackle) this.findTackle(players, ball);
  }

  /** Every player as drawn at this moment. */
  frames(): ContactPlayerFrame[] {
    return this.script.map((p) => {
      const body = this.bodies.get(p.id)!;
      const down = this.tackle?.carrier === p.id || this.tackle?.by === p.id;
      const own = p.side === 'offense' || this.scripted;
      const onRoute = own && body.free && !this.tackle;
      const back = onRoute || (own && p.segmentType === 'block' && this.passBlocking && !this.openField);
      const backpedal = !body.foe && (back ? backpedals(p) : body.backpedal);
      return {
        ...p,
        x: body.x,
        z: body.z,
        yaw: back && !body.foe ? (backpedal ? behind(p.yaw) : p.yaw) : body.yaw,
        speedYds: body.foe
          ? Math.min(RUSH_SPEED, Math.hypot(body.vx, body.vz))
          : onRoute ? p.speedYds : Math.hypot(body.vx, body.vz),
        backpedal,
        engagedWith: this.tackle ? null : body.foe,
        down,
      };
    });
  }

  // ------------------------------------------------------------- movement

  private followScript(p: PlayerFrame, body: Body, dt: number): void {
    const gap = Math.hypot(p.x - body.x, p.z - body.z);
    let reach = Infinity;
    if (body.foe) reach = (p.side === 'offense' ? ANCHOR_SPEED : RUSH_SPEED) * dt;
    else if (!body.free) reach = Math.max(RECOVER_SPEED, p.speedYds * 1.25) * dt;
    const k = gap <= reach ? 1 : reach / gap;
    body.x += (p.x - body.x) * k;
    body.z += (p.z - body.z) * k;
    body.free = k === 1;
  }

  private moveTo(body: Body, to: { x: number; z: number }, speed: number, dt: number): void {
    const gap = Math.hypot(to.x - body.x, to.z - body.z);
    const k = Math.min(1, (speed * dt) / Math.max(gap, 1e-6));
    body.x += (to.x - body.x) * k;
    body.z += (to.z - body.z) * k;
    body.free = false;
  }

  /** What this defender is supposed to do on the play. */
  job(id: string): Job {
    const spec = this.man.get(id);
    if (spec) return { kind: 'man', covers: spec.covers };
    const last = this.play.defense.find((t) => t.id === id)?.segments.at(-1);
    const end = last?.type === 'zone' ? last.waypoints.at(-1) : undefined;
    return end ? { kind: 'zone', x: end[0], z: end[1] } : { kind: 'rush' };
  }

  /** You work to get off a block. A few clicks free you. */
  breakBlock(id: string): void {
    const body = this.bodies.get(id);
    if (!body?.foe) return;
    body.held += SHED_CLICK;
    if (body.held < (this.passBlocking && !this.openField && !this.scripted ? HOLD_PASS : HOLD_RUN)) return;
    body.held = 0;
    body.foe = null;
    body.shedUntil = this.time + SHED_SECONDS;
  }

  /** The defender the player you control could block now: the nearest, first those nobody has. */
  blockable(id: string): string | null {
    const body = this.bodies.get(id);
    let best: string | null = null;
    let least = Infinity;
    for (const d of this.defenders) {
      const foe = this.bodies.get(d)!;
      const gap = body ? Math.hypot(foe.x - body.x, foe.z - body.z) : Infinity;
      const cost = gap + (foe.foe && foe.foe !== id ? GRAB_REACH : 0);
      if (gap > GRAB_REACH || foe.shedUntil > this.time || cost >= least) continue;
      least = cost;
      best = d;
    }
    return best;
  }

  /** The player you control goes where you steer. In a block he stays on his man and you drive them both. */
  private moveUser(body: Body, to: { id: string; x: number; z: number }, dt: number): void {
    const foe = this.bodies.get(this.grabbed ?? '');
    const gap = foe ? Math.hypot(foe.x - body.x, foe.z - body.z) : Infinity;
    if (!foe || to.id === this.holder || foe.shedUntil > this.time || gap > GRAB_REACH + 1) {
      this.grabbed = null;
      body.x = to.x;
      body.z = to.z;
      body.free = false;
      return;
    }
    const locked = gap < BLOCK_DISTANCE + GRAB_SLACK;
    if (locked) {
      const dx = to.x - body.x;
      const dz = to.z - body.z;
      const k = Math.min(1, (DRIVE_SPEED * dt) / Math.max(Math.hypot(dx, dz), 1e-6));
      for (const b of [body, foe]) {
        b.x += dx * k;
        b.z += dz * k;
      }
    }
    const him = this.bodies.get(this.keep ? 'qb' : this.run?.to ?? this.holder ?? 'qb') ?? body;
    // Slipping off? Lunge to stay on him.
    const tight = gap < BLOCK_DISTANCE + ENGAGE_SLACK;
    this.moveTo(body, between(foe.x, foe.z, him), tight ? ANCHOR_SPEED : LUNGE_SPEED, dt);
  }

  /** After the whistle everybody slows to a stop. */
  private coast(body: Body, dt: number): void {
    const k = Math.exp(-5 * dt);
    body.x += body.vx * k * dt;
    body.z += body.vz * k * dt;
    body.free = false;
    body.foe = null;
  }

  /** True once the ball carrier picks his own way instead of following the drawn route. */
  private carries(p: PlayerFrame, body: Body): boolean {
    if (this.scripted || p.id !== this.holder) return false;
    if (p.id === 'qb') return this.keep;
    // A receiver turns upfield at once. A back first follows the path to his hole.
    if (!this.run || body.z > -1.5 || p.progress === 1) this.running = p.id;
    return this.running === p.id;
  }

  /** Look at a fan of directions half a second ahead and take the one with the most room downfield. */
  private runWithBall(p: PlayerFrame, body: Body, dt: number): void {
    let best = 0;
    let least = Infinity;
    for (let angle = -1.3; angle <= 1.31; angle += 0.2) {
      // Early on, stay near the hole that was drawn.
      let cost = angle * angle * 1.3;
      for (const ahead of [0.2, 0.45, 0.75]) {
        const x = body.x + Math.sin(angle) * RUNNER_SPEED * ahead;
        const z = body.z + Math.cos(angle) * RUNNER_SPEED * ahead;
        if (body.z < 3) cost += Math.abs(x - p.x) * 0.06;
        if (Math.abs(x) > FIELD.halfWidthYds - 0.8) cost += 3;
        for (const [id, other] of this.bodies) {
          if (other === body) continue;
          const loose = !other.foe;
          const gap = Math.hypot(other.x + (loose ? other.vx * ahead : 0) - x, other.z + (loose ? other.vz * ahead : 0) - z);
          if (this.isDefender(id)) cost += loose ? 1.6 / (gap * gap + 0.3) : Math.max(0, 0.85 - gap) * 2.5;
          else cost += Math.max(0, 0.6 - gap);
        }
      }
      if (cost < least) {
        least = cost;
        best = angle;
      }
    }
    const k = Math.min(1, dt * 7);
    body.x += lerp(body.vx, Math.sin(best) * RUNNER_SPEED, k) * dt;
    body.z += lerp(body.vz, Math.cos(best) * RUNNER_SPEED, k) * dt;
    body.x = clamp(body.x, 0.4 - FIELD.halfWidthYds, FIELD.halfWidthYds - 0.4);
    body.free = false;
  }

  private isDefender(id: string): boolean {
    return this.defenders.has(id);
  }

  // -------------------------------------------------------------- defense

  private moveDefender(p: PlayerFrame, body: Body, dt: number, ball: BallInfo, live: boolean): void {
    const group = this.groups.get(p.id)!;
    let speed = Math.max(TOP_SPEED[group], p.speedYds);
    let goal = { x: p.x, z: p.z };

    const spec = this.man.get(p.id);
    const chase = live ? this.chased(group, spec) : null;
    const pass = live && ball.pass && this.time > ball.pass.thrown + 0.25 ? ball.pass : null;
    const qb = this.bodies.get('qb');
    const back = this.option && this.bodies.get(this.option.run.to);
    const read = live && back && qb && this.option!.key === p.id && this.holder === 'qb' && !this.keep ? this.option : null;

    if (read && back && qb) {
      // The defender the quarterback is reading shows his choice right away, and takes one thing away.
      const throwTo = this.bodies.get(playReads(this.play).find((id) => id !== read.run.to) ?? '');
      speed = Math.max(speed, 7);
      if (this.attacks) {
        goal = read.kind === 'rpo' ? { x: back.x, z: Math.max(back.z, -1.5) } : { x: qb.x, z: qb.z };
        if (read.kind === 'option') {
          // He waits outside until the quarterback comes to him, then attacks. That leaves time to pitch.
          speed = 5;
          if (this.time < read.run.start - 0.25) goal = { x: qb.x + Math.sign(back.x - qb.x) * 3.2, z: 0.4 };
        }
        // Nobody is assigned to block him, so he gets there.
        body.shedUntil = this.time + 0.7;
      } else if (read.kind === 'option') {
        // Stays outside the back, so the pitch goes nowhere.
        goal = { x: back.x + Math.sign(back.x - qb.x) * 0.5, z: Math.max(0.3, back.z + 2) };
        body.shedUntil = this.time + 0.7;
      } else if (throwTo) goal = { x: throwTo.x + Math.sign(qb.x - throwTo.x), z: Math.max(3, throwTo.z) };
    } else if (chase) {
      goal = this.pursuit(body, group, chase, speed);
    } else if (pass && (!spec || spec.covers === pass.target)) {
      // Everyone rallies to a throw, except men covering somebody else.
      // Go to the ball. Unless he was already sitting on it, he arrives beside the receiver.
      const gap = Math.hypot(body.x - pass.x, body.z - pass.z);
      // A man defender plays through the receiver's hands: he can break it up, but rarely picks it off.
      const k = gap > 0.9 || spec ? 0.9 / Math.max(gap, 0.1) : 0;
      goal = { x: pass.x + (body.x - pass.x) * k, z: pass.z + (body.z - pass.z) * k };
    } else if (spec) {
      const him = this.bodies.get(spec.covers)!;
      const lag = live ? MAN_LAG : 0;
      const [x, z] = manSpot(him.x - him.vx * lag, him.z - him.vz * lag, spec);
      goal = { x, z };
      speed = Math.max(speed, Math.hypot(him.vx, him.vz) + 0.5);
    } else if (live && p.segmentType === 'blitz') {
      if (qb && this.time > this.play.snapTime + 1.3) goal = qb;
    } else if (live && p.segmentType === 'zone') {
      goal = this.zoneSpot(p, body);
    }

    if (body.foe) speed = RUSH_SPEED;
    const dx = goal.x - body.x;
    const dz = goal.z - body.z;
    const gap = Math.hypot(dx, dz);
    // Slow down on arrival, except into a tackle.
    const want = Math.min(speed, gap * (chase || goal === qb ? 30 : 9));
    const ux = gap > 1e-6 ? (dx / gap) * want : 0;
    const uz = gap > 1e-6 ? (dz / gap) * want : 0;
    const change = Math.hypot(ux - body.vx, uz - body.vz);
    const k = change > 0 ? Math.min(1, (DEFENDER_ACCEL * dt) / change) : 1;
    body.x += (body.vx + (ux - body.vx) * k) * dt;
    body.z += (body.vz + (uz - body.vz) * k) * dt;
    body.free = false;
  }

  /** The ball carrier this defender is after, once he has had time to see it. */
  private chased(group: Group, spec?: ManSpec): Body | null {
    const since = this.time - this.heldSince;
    if (this.run) {
      if (this.time < this.play.snapTime + READ_RUN[group]) return null;
      const runner = this.holder === 'qb' && (this.time > (this.option ? this.keptAt + READ_RUN[group] : this.run.end + 0.3)) ? 'qb' : this.run.to;
      // The man covering a back who has not taken the ball yet simply stays with him.
      return spec?.covers === runner && this.holder !== runner ? null : this.bodies.get(runner) ?? null;
    }
    if (!this.holder) return null;
    const body = this.bodies.get(this.holder) ?? null;
    if (this.holder === 'qb') return body && body.z > -0.3 && this.time > this.play.snapTime + 1 ? body : null;
    return since > 0.1 ? body : null;
  }

  /** Run to where the carrier will be, and keep your own lane until he is close. */
  private pursuit(body: Body, group: Group, him: Body, speed: number): { x: number; z: number } {
    const gap = Math.hypot(him.x - body.x, him.z - body.z);
    const ahead = Math.min(1.2, gap / speed);
    let x = him.x + him.vx * ahead;
    let z = him.z + him.vz * ahead;
    if (gap > 4) x += clamp(body.x - x, -2, 2);
    // Linebackers fill at the line and safeties stay on top until the runner gets there.
    if (gap > 3 && group !== 'DL' && him.z < 1) z = Math.max(z, group === 'LB' ? 1.5 : 5);
    return { x, z };
  }

  /** The spot he drops to, moved toward the most dangerous receiver in his area. */
  private zoneSpot(p: PlayerFrame, body: Body): { x: number; z: number } {
    const deep = p.z > 13;
    const reach = deep ? 9 : 5;
    let threat: Body | null = null;
    let best = Infinity;
    for (const o of this.script) {
      if (o.side !== 'offense' || !isEligibleReceiver(o.id) || o.segmentType === 'block') continue;
      const b = this.bodies.get(o.id)!;
      if (b.z < (deep ? 8 : 1)) continue;
      const side = Math.abs(b.x - p.x);
      const dist = Math.hypot(side, b.z - p.z);
      // A deep defender takes the deepest man near him, an underneath one takes the closest.
      const score = deep ? side - b.z : dist;
      if ((deep ? side : dist) < reach && score < best) {
        best = score;
        threat = b;
      }
    }
    if (!threat) return p;
    const x = p.x + clamp(threat.x - p.x, -4, 4) * (deep ? 0.8 : 1);
    if (deep) return { x, z: Math.max(p.z, threat.z + 1.8) };
    // Close enough: hold his ground. He never gives up his depth before the throw.
    if (Math.hypot(threat.x - body.x, threat.z - body.z) < 2) return body;
    return { x, z: Math.max(p.z, Math.min(p.z + 3, threat.z + 1.5)) };
  }

  // ------------------------------------------------------------- blocking

  /** On runs and screens, give each blocker the defender nearest the path drawn for him. */
  private assignBlocks(players: PlayerFrame[]): void {
    const { snapTime } = this.play;
    // The quarterback reads this man, so the line leaves him alone.
    const unblocked = this.option?.key;
    const pairs: { b: string; d: string; cost: number }[] = [];
    const later = [0.2, 0.5, 0.8, 1.1, 1.4, 1.7, 2].map((s) => evaluatePlayAtTime(this.play, snapTime + s).players);
    players.forEach((b, i) => {
      if (b.side !== 'offense' || b.segmentType !== 'block') return;
      for (const d of players) {
        if (d.side !== 'defense' || d.id === unblocked) continue;
        // A screen lets the rush through on purpose.
        if (this.play.category === 'screen' && this.groups.get(d.id) === 'DL') continue;
        const body = this.bodies.get(d.id)!;
        const cost = Math.min(...later.map((f) => Math.hypot(f[i].x - body.x, f[i].z - body.z)));
        // First the men on the line, who get to the ball soonest.
        pairs.push({ b: b.id, d: d.id, cost: cost - (body.z < 2 ? 2 : 0) });
      }
    });
    pairs.sort((a, b) => a.cost - b.cost);
    const taken = new Set<string>();
    for (const { b, d, cost } of pairs) {
      if (cost > 9 || this.targets.has(b) || taken.has(d)) continue;
      this.targets.set(b, d);
      taken.add(d);
    }
  }

  /** With a runner in the open, each free teammate takes the nearest defender who can still reach him. */
  private blockForRunner(players: PlayerFrame[], movedId?: string): void {
    const him = this.bodies.get(this.holder!);
    if (!him) return;
    const taken = new Set([this.grabbed]);
    const free: string[] = [];
    for (const p of players) {
      if (p.side !== 'offense' || p.id === this.holder || p.id === movedId) continue;
      const { foe } = this.bodies.get(p.id)!;
      if (foe) {
        this.targets.set(p.id, foe);
        taken.add(foe);
      } else free.push(p.id);
    }
    const pairs: { b: string; d: string; cost: number }[] = [];
    for (const d of this.defenders) {
      const foe = this.bodies.get(d)!;
      const threat = Math.hypot(foe.x - him.x, foe.z - him.z);
      if (taken.has(d) || foe.shedUntil > this.time || (foe.z < him.z - 2 && threat > 3)) continue;
      for (const b of free) {
        const body = this.bodies.get(b)!;
        const gap = Math.hypot(foe.x - body.x, foe.z - body.z);
        // Prefer the man he already has, so nobody runs back and forth.
        if (gap < 15) pairs.push({ b, d, cost: gap + threat * 0.6 - (this.targets.get(b) === d ? 3 : 0) });
      }
    }
    pairs.sort((x, y) => x.cost - y.cost);
    const busy = new Set<string>();
    for (const { b, d } of pairs) {
      if (busy.has(b) || taken.has(d)) continue;
      this.targets.set(b, d);
      busy.add(b);
      taken.add(d);
    }
    for (const b of free) if (!busy.has(b)) this.targets.delete(b);
  }

  /** Run block: get to the assigned defender and stay between him and the ball. */
  private blockTarget(p: PlayerFrame, body: Body, dt: number): boolean {
    if (this.scripted || (p.segmentType !== 'block' && !this.openField)) return false;
    const foe = this.bodies.get(this.targets.get(p.id) ?? '');
    const him = this.bodies.get(this.keep ? 'qb' : this.run?.to ?? this.holder ?? 'qb') ?? this.bodies.get('qb');
    if (!foe || !him || foe.shedUntil > this.time) return false;
    const gap = Math.hypot(foe.x - body.x, foe.z - body.z);
    // Pulling and screen linemen first run the path drawn for them.
    if (isLineman(p.label) && gap > 4 && this.time < this.play.snapTime + 1.2) return false;
    const lead = gap < 1.5 ? 0 : Math.min(this.openField ? 1 : 0.4, gap / 8);
    this.moveTo(
      body,
      // Once he has him, he drives his legs and moves him back.
      between(foe.x + foe.vx * lead, foe.z + foe.vz * lead, him, body.foe ? 0.7 : BLOCK_DISTANCE),
      body.foe ? ANCHOR_SPEED : isLineman(p.label) ? 5.6 : 7.5,
      dt,
    );
    return true;
  }

  /**
   * Give each free pass blocker the nearest unblocked rusher, and the first spot where he can cut
   * him off from the quarterback. Blockers already in contact stay in front of their man.
   */
  private pickRushers(players: PlayerFrame[]): Map<string, { x: number; z: number }> {
    const out = new Map<string, { x: number; z: number }>();
    const qb = this.bodies.get('qb');
    if (!qb || (this.holder && this.holder !== 'qb')) return out;
    const linemen = players.filter((p) => p.side === 'offense' && p.segmentType === 'block');
    for (const p of linemen) {
      const foe = this.bodies.get(this.bodies.get(p.id)!.foe ?? '');
      if (foe) out.set(p.id, between(foe.x, foe.z, qb));
    }
    const pairs = players
      .filter((d) => {
        const db = this.bodies.get(d.id)!;
        return d.side === 'defense' && !db.foe && db.z < 1.5 && db.shedUntil <= this.time;
      })
      .flatMap((d) => {
        const db = this.bodies.get(d.id)!;
        return linemen
          .filter((b) => !out.has(b.id))
          .map((b) => {
            const bb = this.bodies.get(b.id)!;
            return { b: b.id, d: d.id, bb, db, dist: Math.hypot(db.x - bb.x, db.z - bb.z) };
          });
      })
      .filter((pair) => pair.dist < SLIDE_REACH)
      .sort((a, b) => a.dist - b.dist);
    const taken = new Set<string>();
    for (const { b, d, bb, db } of pairs) {
      if (out.has(b) || taken.has(d)) continue;
      taken.add(d);
      for (let ahead = 0; ahead <= INTERCEPT_SECONDS; ahead += 0.1) {
        const spot = between(db.x + db.vx * ahead, db.z + db.vz * ahead, qb);
        out.set(b, spot);
        if (Math.hypot(spot.x - bb.x, spot.z - bb.z) <= SLIDE_SPEED * ahead) break;
      }
    }
    return out;
  }

  private contact(players: PlayerFrame[], dt: number, ball: BallInfo, movedId?: string): void {
    const blockers = players.filter((p) =>
      p.side === 'offense' && p.id !== this.holder &&
      (p.id === movedId ? this.grabbed !== null : p.segmentType === 'block' || this.openField),
    );
    // Someone you steer without blocking is only in the way.
    const inTheWay = movedId && !this.isDefender(movedId) && !this.grabbed && movedId !== this.holder && (this.openField || !this.passBlocking);
    const defenders = players
      .filter((p) => p.side === 'defense')
      .map((p) => ({ id: p.id, body: this.bodies.get(p.id)! }));
    const blockable = defenders.filter((d) => d.body.shedUntil <= this.time);
    const passSet = this.passBlocking && !this.openField;
    const give = passSet ? PASS_BLOCKER_GIVE : BLOCKER_GIVE;
    const qb = this.bodies.get('qb');
    const runner = this.holder && this.holder !== 'qb' && this.holder !== movedId ? this.bodies.get(this.holder) : null;
    for (let pass = 0; pass < 3; pass += 1) {
      for (const b of blockers) {
        const bb = this.bodies.get(b.id)!;
        for (const d of blockable) push(bb, d.body, BLOCK_DISTANCE, give);
        // The runner goes around his own blockers.
        if (runner && !this.scripted) push(bb, runner, 0.5, 0);
      }
      if (!this.scripted) {
        defenders.forEach((a, i) => defenders.slice(i + 1).forEach((b) => push(a.body, b.body, 0.7, 0.5)));
      }
      if (inTheWay) for (const d of defenders) push(this.bodies.get(movedId)!, d.body, 0.8, 0);
      if (qb && !ball.sack) for (const d of defenders) push(qb, d.body, QB_DISTANCE, 0);
    }

    for (const p of players) this.bodies.get(p.id)!.foe = null;
    for (const b of blockers) {
      const bb = this.bodies.get(b.id)!;
      const reach = BLOCK_DISTANCE + (b.id === movedId ? GRAB_SLACK : ENGAGE_SLACK);
      let nearest = reach;
      for (const d of blockable) {
        if (b.id === movedId && d.id !== this.grabbed) continue;
        const dist = Math.hypot(d.body.x - bb.x, d.body.z - bb.z);
        if (dist > reach) continue;
        d.body.foe = b.id;
        if (dist <= nearest) {
          nearest = dist;
          bb.foe = d.id;
        }
      }
    }
    if (this.scripted) return;
    for (const { body } of defenders) {
      body.held = body.foe ? body.held + dt : Math.max(0, body.held - dt);
      if (body.held < (passSet ? HOLD_PASS : HOLD_RUN)) continue;
      body.held = 0;
      body.foe = null;
      body.shedUntil = this.time + SHED_SECONDS;
    }
  }

  private findTackle(players: PlayerFrame[], ball: BallInfo): void {
    if (!this.holder || (this.holder === 'qb' && !ball.sack && !this.run)) return;
    // The exchange itself is safe, so a runner is never tackled before he has the ball.
    if (this.time - this.heldSince < 0.05) return;
    const him = this.bodies.get(this.holder);
    if (!him) return;
    for (const p of players) {
      if (p.side !== 'defense') continue;
      const body = this.bodies.get(p.id)!;
      // A blocked defender only gets there if the runner comes right to him.
      if (Math.hypot(body.x - him.x, body.z - him.z) > (body.foe ? 0.6 : TACKLE_DISTANCE)) continue;
      this.tackle = { carrier: this.holder, by: p.id };
      return;
    }
  }

  /** Which way a player looks: at his opponent, where he runs, or back at the ball. */
  private face(p: PlayerFrame, body: Body, dt: number): void {
    if (this.tackle) return;
    const foe = body.foe ? this.bodies.get(body.foe) : null;
    const speed = Math.hypot(body.vx, body.vz);
    let yaw = p.side === 'defense' ? Math.PI : 0;
    body.backpedal = false;
    if (foe) yaw = Math.atan2(foe.x - body.x, foe.z - body.z);
    else if (speed > 0.6) {
      yaw = Math.atan2(body.vx, body.vz);
      // Defenders drop with their eyes on the quarterback until they have to turn and run.
      body.backpedal = p.side === 'defense' && this.holder === 'qb' && speed < BACKPEDAL_MAX && Math.cos(yaw) > 0.3;
      if (body.backpedal) yaw += Math.PI;
    } else if (p.side === 'defense') {
      const him = this.bodies.get(this.holder ?? 'qb');
      if (him) yaw = Math.atan2(him.x - body.x, him.z - body.z);
    }
    const turn = Math.atan2(Math.sin(yaw - body.yaw), Math.cos(yaw - body.yaw));
    body.yaw += clamp(turn, -12 * dt, 12 * dt);
  }
}

const behind = (yaw: number): number => Math.atan2(-Math.sin(yaw), -Math.cos(yaw));

/** The spot next to a defender, on the side of the player being protected. */
function between(x: number, z: number, protect: { x: number; z: number }, room = BLOCK_DISTANCE): { x: number; z: number } {
  const gap = Math.max(Math.hypot(protect.x - x, protect.z - z), 1e-6);
  return { x: x + ((protect.x - x) / gap) * room, z: z + ((protect.z - z) / gap) * room };
}

/** Push two bodies apart until they are `min` yards from each other. `give` is the share body a takes. */
function push(a: Body, b: Body, min: number, give: number): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d >= min) return;
  // Exactly on top of each other: separate along the field.
  const nx = d > 1e-6 ? dx / d : 0;
  const nz = d > 1e-6 ? dz / d : 1;
  const overlap = min - d;
  a.x -= nx * overlap * give;
  a.z -= nz * overlap * give;
  b.x += nx * overlap * (1 - give);
  b.z += nz * overlap * (1 - give);
  if (give > 0) a.free = false;
  if (give < 1) b.free = false;
}

// ----------------------------------------------------------------- Studio

export interface PassPlan {
  target: string;
  start: number;
  end: number;
}

interface Replay {
  /** One entry per step of DT seconds. */
  steps: { frames: ContactPlayerFrame[]; free: boolean[] }[];
  pass: PassPlan | null;
  run: RunPlan | null;
}

const cache = new WeakMap<PlayDocument, Replay>();

/** A receiver with this much room (yards) when the ball arrives counts as open. */
export const OPEN_ROOM = 1.2;

/** The first read with room when the ball gets there, else whoever has the most. */
export function choosePass(play: PlayDocument, field: FieldSim, release: number): (PassPlan & { x: number; z: number; room: number }) | null {
  const now = evaluatePlayAtTime(play, release).players;
  const qb = now.find((p) => p.id === 'qb');
  if (!qb) return null;
  const reads = playReads(play);
  const options = now
    .filter((p) => p.side === 'offense' && isEligibleReceiver(p.id) && p.segmentType && p.segmentType !== 'block')
    .filter((p) => play.category !== 'screen' || p.id === 'rb')
    .map((p) => {
      let flight = 0.6;
      let spot = p;
      for (let i = 0; i < 4; i += 1) {
        spot = evaluatePlayerAtTime(play, p.id, release + flight)!;
        flight = clamp(Math.hypot(spot.x - qb.x, spot.z - qb.z) / PASS_SPEED, 0.2, 2.5);
      }
      const room = Math.min(
        ...play.defense.map((d) => {
          const body = field.bodies.get(d.id)!;
          return Math.hypot(body.x - spot.x, body.z - spot.z) - 3 * flight;
        }),
      );
      const place = reads.includes(p.id) ? reads.indexOf(p.id) : reads.length;
      return { target: p.id, start: release, end: release + flight, x: spot.x, z: spot.z, room, place };
    })
    .sort((a, b) => a.place - b.place);
  return options.find((o) => o.room >= OPEN_ROOM) ?? options.sort((a, b) => b.room - a.room)[0] ?? null;
}

function replay(play: PlayDocument): Replay {
  const cached = cache.get(play);
  if (cached) return cached;
  const field = new FieldSim(play);
  const option = optionPlan(play);
  // On an option he makes the right read: give or pitch when that is open, otherwise keep it.
  const gives = option && (option.kind === 'rpo' ? !field.attacks : field.attacks);
  const run = option ? (gives ? option.run : null) : runPlan(play);
  const keeps = option?.kind === 'option' && !gives ? option.run.start - 0.2 : Infinity;
  const special = playUnit(play) === 'special';
  const release = special ? undefined : run ? undefined : play.events.find((e) => e.type === 'PASS_RELEASE')?.time;
  let pass: ReturnType<typeof choosePass> = null;
  const steps: Replay['steps'] = [];
  const count = Math.ceil(play.duration / DT) + 1;
  for (let i = 0; i <= count; i += 1) {
    const t = i * DT;
    if (release !== undefined && t >= release && !pass) pass = choosePass(play, field, release);
    let holder: string | null = special ? null : 'qb';
    if (run && t >= run.start) holder = run.to;
    if (pass) holder = t >= pass.end ? pass.target : null;
    field.step(i === 0 ? 0 : DT, {
      holder,
      keep: t >= keeps,
      pass: pass && t < pass.end ? { x: pass.x, z: pass.z, time: pass.end, thrown: pass.start, target: pass.target } : null,
    });
    const frames = field.frames();
    steps.push({ frames, free: frames.map((p) => field.bodies.get(p.id)!.free) });
  }
  const out: Replay = { steps, run, pass: pass && { target: pass.target, start: pass.start, end: pass.end } };
  cache.set(play, out);
  return out;
}

/** Who gets the ball in the Studio, and when. */
export const playBallPlan = (play: PlayDocument): Pick<Replay, 'pass' | 'run'> => replay(play);

/** The play at a time, with reactions and contact. Offense players nobody touches are exactly on their routes. */
export function evaluateWithContact(
  play: PlayDocument,
  time: number,
): Omit<PlayFrame, 'players'> & { players: ContactPlayerFrame[] } {
  const { steps } = replay(play);
  const frame = evaluatePlayAtTime(play, time);
  const at = clamp(frame.time / DT, 0, steps.length - 1);
  const i = Math.floor(at);
  const j = Math.min(steps.length - 1, i + 1);
  const k = at - i;
  const players = frame.players.map((p, n): ContactPlayerFrame => {
    const a = steps[i].frames[n];
    const b = steps[j].frames[n];
    if (steps[i].free[n] && steps[j].free[n]) return { ...a, ...p, yaw: a.backpedal ? behind(p.yaw) : p.yaw };
    const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    return {
      ...a,
      ...p,
      x: lerp(a.x, b.x, k),
      z: lerp(a.z, b.z, k),
      yaw: a.yaw + turn * k,
      speedYds: lerp(a.speedYds, b.speedYds, k),
    };
  });
  return { ...frame, players };
}
