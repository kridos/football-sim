import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RigJoints } from './playerRig';

/**
 * Turns player.glb (built in Blender) into meshes the existing rig can drive.
 *
 * The model is stored with its arms held out. The bones here are built so that zero
 * rotation means standing straight with the arms down, which is what playerRig.ts expects.
 */

export type PartName =
  | 'jersey' | 'pants' | 'belt' | 'sock' | 'shoe' | 'glove' | 'band' | 'skin' | 'eye' | 'helmet' | 'mask' | 'strap' | 'pad';
export type PlayerParts = Record<PartName, THREE.SkinnedMesh>;

/** Model units to yards, and the lift that puts the cleats on the turf. */
const SCALE = 1.2;
const LIFT = 0.024;

const joint = (x: number, up: number, front: number) => new THREE.Vector3(x, up + LIFT, front).multiplyScalar(SCALE);
/** Joint centers of the stored pose, measured in Blender. Limbs are the +X side. */
const AT = {
  pelvis: joint(0, 0.9, 0),
  torso: joint(0, 1.0, -0.005),
  chest: joint(0, 1.17, -0.01),
  head: joint(0, 1.45, 0),
  hip: joint(0.095, 0.885, 0.005),
  knee: joint(0.14, 0.475, -0.012),
  ankle: joint(0.172, 0.085, -0.055),
  shoulder: joint(0.178, 1.345, -0.012),
  elbow: joint(0.283, 1.105, -0.018),
  wrist: joint(0.366, 0.905, 0.055),
};
const DOWN = new THREE.Vector3(0, -1, 0);

export interface PlayerSkeleton {
  /** Add this to the figure's group. */
  root: THREE.Bone;
  rig: RigJoints;
  skeleton: THREE.Skeleton;
}

/** One skeleton per player. `order` is the joint order stored in the model file. */
export function buildSkeleton(order: string[]): PlayerSkeleton {
  const bones: Record<string, THREE.Bone> = {};
  const bind: Record<string, THREE.Matrix4> = {};
  const add = (name: string, parent: string | null, offset: THREE.Vector3, at: THREE.Vector3, turn = new THREE.Quaternion()) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(offset);
    if (parent) bones[parent].add(bone);
    bones[name] = bone;
    bind[name] = new THREE.Matrix4().compose(at, turn, new THREE.Vector3(1, 1, 1));
  };
  add('body', null, new THREE.Vector3(), new THREE.Vector3());
  const spine: [string, string, THREE.Vector3, THREE.Vector3][] = [
    ['pelvis', 'body', AT.pelvis, new THREE.Vector3()],
    ['torso', 'pelvis', AT.torso, AT.pelvis],
    ['chest', 'torso', AT.chest, AT.torso],
    ['head', 'chest', AT.head, AT.chest],
  ];
  for (const [name, parent, at, from] of spine) add(name, parent, at.clone().sub(from), at);

  for (const [side, s] of [['Pos', 1], ['Neg', -1]] as const) {
    const at = (v: THREE.Vector3) => new THREE.Vector3(v.x * s, v.y, v.z);
    const limb = (names: [string, string, string], parent: string, from: THREE.Vector3, points: THREE.Vector3[], straightEnd: boolean) => {
      const [a, b, c] = points.map(at);
      const upper = new THREE.Quaternion().setFromUnitVectors(DOWN, b.clone().sub(a).normalize());
      const lower = new THREE.Quaternion().setFromUnitVectors(DOWN, c.clone().sub(b).normalize());
      add(names[0], parent, a.clone().sub(from), a, upper);
      add(names[1], names[0], new THREE.Vector3(0, -a.distanceTo(b), 0), b, lower);
      add(names[2], names[1], new THREE.Vector3(0, -b.distanceTo(c), 0), c, straightEnd ? undefined : lower);
    };
    limb([`leg${side}`, `knee${side}`, `ankle${side}`], 'pelvis', AT.pelvis, [AT.hip, AT.knee, AT.ankle], true);
    limb([`arm${side}`, `elbow${side}`, `hand${side}`], 'chest', AT.chest, [AT.shoulder, AT.elbow, AT.wrist], false);
  }
  const skeleton = new THREE.Skeleton(order.map((n) => bones[n]), order.map((n) => bind[n].clone().invert()));
  return { root: bones.body, rig: bones as unknown as RigJoints, skeleton };
}

/** Pull the parts out of the loaded file and bake the scale into the geometry once. */
export function readParts(scene: THREE.Object3D): { parts: PlayerParts; order: string[] } {
  const parts = {} as PlayerParts;
  let order: string[] = [];
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    parts[o.name as PartName] = o;
    order = o.skeleton.bones.map((b) => b.name);
    if (o.geometry.userData.ready) return;
    o.geometry.translate(0, LIFT, 0).scale(SCALE, SCALE, SCALE);
    o.geometry.userData.ready = true;
  });
  return { parts, order };
}

const painted = new Map<string, THREE.BufferGeometry>();

/** Merge parts into one mesh. Each part's stored shading is multiplied by its team color. */
export function paintModel(parts: PlayerParts, colors: [part: PartName, color: string][]): THREE.BufferGeometry {
  const key = colors.flat().join('|');
  let geometry = painted.get(key);
  if (!geometry) {
    geometry = mergeGeometries(
      colors.map(([name, hex]) => {
        const source = parts[name].geometry;
        const out = new THREE.BufferGeometry().setIndex(source.index);
        for (const a of ['position', 'normal', 'skinIndex', 'skinWeight']) out.setAttribute(a, source.getAttribute(a));
        const shade = source.getAttribute('color');
        const tint = new THREE.Color(hex);
        const values = new Float32Array(shade.count * 3);
        for (let i = 0; i < shade.count; i += 1) {
          values.set([shade.getX(i) * tint.r, shade.getY(i) * tint.g, shade.getZ(i) * tint.b], i * 3);
        }
        return out.setAttribute('color', new THREE.BufferAttribute(values, 3));
      }),
    )!;
    painted.set(key, geometry);
  }
  return geometry;
}
