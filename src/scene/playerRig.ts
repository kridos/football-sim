import type * as THREE from 'three';

/**
 * Procedural run-cycle math for the articulated player rig.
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
