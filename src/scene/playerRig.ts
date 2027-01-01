import type * as THREE from 'three';
import type { ContactPlayerFrame } from '../sim/contact';
import { clamp } from '../sim/units';

/**
 * Procedural run-cycle math for the player skeleton (see playerModel.ts).
 *
 * A player is a hierarchy of joint groups (hip, knee, ankle, shoulder, elbow,
 * torso, head). Nothing here touches React: the render loops in Players.tsx and
 * GameScene.tsx call advanceRunPhase once per frame and applyRigPose with the
 * player's instantaneous speed in yards per second.
 *
 * Local forward is +Z, up is +Y. Rotation around X: positive swings a limb
 * down-and-back (toward -Z), negative swings it forward.
 */

export interface RigJoints {
  /** Whole body above the feet: carries the forward lean and the vertical bob. */
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  /** +X side limbs. */
  armPos: THREE.Group;
  elbowPos: THREE.Group;
  legPos: THREE.Group;
  kneePos: THREE.Group;
  anklePos: THREE.Group;
  /** -X side limbs. */
  armNeg: THREE.Group;
  elbowNeg: THREE.Group;
  legNeg: THREE.Group;
  kneeNeg: THREE.Group;
  ankleNeg: THREE.Group;
  /** Hips and upper spine. They share the bend with the torso. */
  pelvis: THREE.Group;
  chest: THREE.Group;
}

/** Run-cycle phase in radians (one full cycle = two steps). Advances faster at higher speed. */
export function advanceRunPhase(phase: number, speedYds: number, dt: number): number {
  const speed = Math.max(0, speedYds);
  // Stride cadence in cycles per second: 0.35 at a standstill (subtle idle sway) up to 3.2 at a sprint.
  const cadence = Math.min(3.2, Math.max(0.35, speed / 3.4));
  return (phase + cadence * Math.PI * 2 * dt) % (Math.PI * 2);
}

/** Write the run-cycle pose for the given speed and phase directly into the joint rotations. */
export function applyRigPose(rig: RigJoints, speedYds: number, phase: number): void {
  const speed = Math.max(0, speedYds);
  // 0 = standing, 1 = full sprint.
  const run = Math.min(1, speed / 7.5);
  const s = Math.sin(phase);
  const c = Math.cos(phase);

  // Legs: the +X leg is forward at s > 0, the -X leg is forward at s < 0.
  const hipSwing = 0.1 + 0.72 * run;
  const hipPos = -0.1 - hipSwing * s;
  const hipNeg = -0.1 + hipSwing * s;

  // Knees bend only backward. The knee flexes most while the leg swings forward under the body.
  const kneeBase = 0.16 + 0.2 * run;
  const kneeAmp = 0.2 + 1.2 * run;
  const kneePos = kneeBase + kneeAmp * Math.pow(Math.max(0, c), 1.4);
  const kneeNeg = kneeBase + kneeAmp * Math.pow(Math.max(0, -c), 1.4);

  // Ankles keep the cleats close to the turf, with a little toe point in the swing.
  const anklePos = clamp(-(hipPos + kneePos) * 0.55, -0.55, 0.65);
  const ankleNeg = clamp(-(hipNeg + kneeNeg) * 0.55, -0.55, 0.65);

  rig.legPos.rotation.set(hipPos, 0, 0.025);
  rig.kneePos.rotation.set(kneePos, 0, 0);
  rig.anklePos.rotation.set(anklePos, 0, 0);
  rig.legNeg.rotation.set(hipNeg, 0, -0.025);
  rig.kneeNeg.rotation.set(kneeNeg, 0, 0);
  rig.ankleNeg.rotation.set(ankleNeg, 0, 0);

  // Arms swing opposite the legs, with elbows bent more at speed and more on the forward swing.
  const armSwing = 0.1 + 0.62 * run;
  const armPos = 0.08 + armSwing * s;
  const armNeg = 0.08 - armSwing * s;
  const elbowBase = 0.35 + 0.75 * run;
  const elbowPos = -(elbowBase + 0.3 * run * Math.max(0, -s));
  const elbowNeg = -(elbowBase + 0.3 * run * Math.max(0, s));
  const armOut = 0.13 + 0.06 * run;

  rig.armPos.rotation.set(armPos, 0, armOut);
  rig.elbowPos.rotation.set(elbowPos, 0, 0);
  rig.armNeg.rotation.set(armNeg, 0, -armOut);
  rig.elbowNeg.rotation.set(elbowNeg, 0, 0);

  // Torso: lean into the run, counter-rotate the shoulders against the legs, keep the head level.
  const lean = 0.05 + 0.2 * run;
  const twist = 0.16 * (0.2 + run) * s;
  rig.body.rotation.set(lean, 0, 0);
  rig.body.position.y = 0.035 * run * (0.5 - 0.5 * s * s);
  rig.torso.rotation.set(0, twist, 0);
  rig.head.rotation.set(-lean * 0.65, -twist * 0.6, 0);
}

/** Rotation around X for each joint, plus how far the body drops. */
interface Stance {
  drop: number;
  lean: number;
  hip: number;
  knee: number;
  ankle: number;
  head: number;
  /** [arm, elbow] for the +X and -X sides. */
  armPos: [number, number];
  armNeg: [number, number];
}

/** Lineman before the snap: hand on the turf, head up. */
const THREE_POINT: Stance = {
  drop: 0.48, lean: 1.62, hip: -1.35, knee: 2, ankle: -0.65, head: -1.25, armPos: [-1.62, -0.05], armNeg: [-1.05, -1.2],
};
/** Everyone else before the snap: knees bent, hands on the thighs. */
const READY: Stance = {
  drop: 0.09, lean: 0.5, hip: -0.55, knee: 0.85, ankle: -0.3, head: -0.35, armPos: [-0.75, -0.5], armNeg: [-0.75, -0.5],
};
/** Locked up with an opponent: low hips, both hands into his chest. */
const BLOCK: Stance = {
  drop: 0.1, lean: 0.42, hip: -0.5, knee: 0.8, ankle: -0.3, head: -0.3, armPos: [-0.95, -1.15], armNeg: [-0.95, -1.15],
};

const LINEMAN = /^(LT|LG|C|RG|RT|DE|DT|NT|LS|LE|RE|R\d)/;
export const isLineman = (label: string): boolean => LINEMAN.test(label);

/** Blend the current pose toward a stance. Legs keep part of their stride so blockers still churn. */
function blendStance(rig: RigJoints, stance: Stance, weight: number, legWeight = weight): void {
  if (weight <= 0) return;
  const mix = (group: THREE.Group, x: number, w: number) => {
    group.rotation.x += (x - group.rotation.x) * w;
  };
  rig.body.position.y += (-stance.drop - rig.body.position.y) * weight;
  mix(rig.body, 0, weight);
  mix(rig.torso, stance.lean, weight);
  mix(rig.head, stance.head, weight);
  mix(rig.armPos, stance.armPos[0], weight);
  mix(rig.elbowPos, stance.armPos[1], weight);
  mix(rig.armNeg, stance.armNeg[0], weight);
  mix(rig.elbowNeg, stance.armNeg[1], weight);
  for (const leg of [rig.legPos, rig.legNeg]) mix(leg, stance.hip, legWeight);
  for (const knee of [rig.kneePos, rig.kneeNeg]) mix(knee, stance.knee, legWeight);
  for (const ankle of [rig.anklePos, rig.ankleNeg]) mix(ankle, stance.ankle, legWeight);
}

/** One frame of animation for one player. Shared by the Studio and Play mode. */
export function animatePlayer(
  group: THREE.Group,
  player: ContactPlayerFrame,
  phases: Map<string, number>,
  dt: number,
  time: number,
  snapTime: number,
): void {
  const rig = group.userData.rig as RigJoints | undefined;
  if (!rig?.head) return;
  // Turn over a few frames instead of snapping to a new heading.
  const turn = player.yaw - group.rotation.y;
  group.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 12);

  const phase = advanceRunPhase(phases.get(player.id) ?? 0, player.speedYds, player.backpedal ? -dt : dt);
  phases.set(player.id, phase);
  applyRigPose(rig, player.speedYds, phase);

  // Come out of the pre-snap stance in the first quarter second. Players in motion are already running.
  const set = clamp((snapTime + 0.25 - time) / 0.25, 0, 1) * clamp(1 - player.speedYds / 2, 0, 1);
  if (set > 0 && player.id !== 'qb') blendStance(rig, isLineman(player.label) ? THREE_POINT : READY, set);

  // Ease in and out of a block, so players do not snap into the pose.
  const target = player.engagedWith ? 1 : 0;
  const block = (group.userData.block as number | undefined) ?? 0;
  const next = block + (target - block) * Math.min(1, dt * 12);
  group.userData.block = next;
  if (next > 0.01) blendStance(rig, BLOCK, next, next * 0.6);

  // Fall forward when tackled.
  const fall = (group.userData.fall as number | undefined) ?? 0;
  const fell = fall + ((player.down ? 1 : 0) - fall) * Math.min(1, dt * 7);
  group.userData.fall = fell;
  if (fell > 0.01) {
    rig.body.rotation.x += (1.5 - rig.body.rotation.x) * fell;
    rig.body.position.y += (0.2 - rig.body.position.y) * fell;
  }

  // Bend at the hips, waist and chest instead of folding at the waist. The legs stay where they were.
  const { x, y } = rig.torso.rotation;
  rig.pelvis.rotation.x = x * 0.4;
  rig.torso.rotation.set(x * 0.3, y / 2, 0);
  rig.chest.rotation.set(x * 0.3, y / 2, 0);
  rig.legPos.rotation.x -= x * 0.4;
  rig.legNeg.rotation.x -= x * 0.4;
}
