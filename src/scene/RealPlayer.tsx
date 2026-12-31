import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from '../assets/player.glb?url';
import foldsUrl from '../assets/jersey_n.png?url';
import { buildSkeleton, paintModel, readParts } from './playerModel';
import type { RigJoints } from './playerRig';
import { MODEL_CLOTH, MODEL_SKIN, getModelHelmetMaterial, getModelJerseyMaterial } from './textures';

export interface PlayerColors {
  jersey: string;
  number: number | string;
  helmet: string;
  stripe: string;
  facemask: string;
  pants: string;
  sock: string;
  glove: string;
  shoe: string;
  skin: string;
}

const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 1.05, 0), 1.7);

/** The Blender player: real body proportions, draped jersey, full helmet. Writes its joints into `rig`. */
export function RealPlayer({ colors, rig }: { colors: PlayerColors; rig: RigJoints }) {
  const gltf = useLoader(GLTFLoader, modelUrl);
  const folds = useLoader(THREE.TextureLoader, foldsUrl);
  const key = JSON.stringify(colors);

  const { root, joints, bones } = useMemo(() => {
    const c = JSON.parse(key) as PlayerColors;
    const { parts, order } = readParts(gltf.scene);
    const { root: bone, rig: made, skeleton } = buildSkeleton(order);
    folds.flipY = false;
    const group = new THREE.Group();
    group.add(bone);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = BOUNDS;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    add(parts.jersey.geometry, getModelJerseyMaterial(c.jersey, c.number, folds));
    add(parts.helmet.geometry, getModelHelmetMaterial(c.helmet, c.stripe));
    add(paintModel(parts, [['skin', c.skin], ['eye', '#ffffff']]), MODEL_SKIN);
    add(
      paintModel(parts, [
        ['pants', c.pants], ['belt', '#17171b'], ['sock', c.sock], ['shoe', c.shoe], ['glove', c.glove],
        ['band', '#e8e8e4'], ['mask', c.facemask], ['strap', '#e8e8e4'], ['pad', '#1b1b20'],
      ]),
      MODEL_CLOTH,
    );
    return { root: group, joints: made, bones: skeleton };
  }, [gltf, folds, key]);

  useEffect(() => {
    Object.assign(rig, joints);
  }, [rig, joints]);

  useEffect(() => () => bones.dispose(), [bones]);

  return <primitive object={root} dispose={null} />;
}

useLoader.preload(GLTFLoader, modelUrl);
useLoader.preload(THREE.TextureLoader, foldsUrl);
