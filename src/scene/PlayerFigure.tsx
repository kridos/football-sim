import { forwardRef } from 'react';
import * as THREE from 'three';
import { HUSKIES_DARK, HUSKIES_GOLD, HUSKIES_PURPLE } from '../data/teams';
import type { PlayerTrack, TeamSide } from '../types/play';
import {
  getBodyMaterial,
  getLabelTexture,
  getNumberPlateMaterial,
  labelAspect,
} from './textures';

/**
 * Procedural stylized football player built from shared Three.js primitives
 * (capsules, spheres, a box). Scene units are yards, so sizes are given in
 * yards: a 6 ft 3 in player is about 2.1 yards tall.
 *
 * Local forward is +Z. rotation.y = 0 faces downfield (+Z).
 *
 * Swap-in slot for free rigged models (e.g. Mixamo glTF/GLB): replace the
 * meshes inside this component with a <primitive object={gltf.scene} /> and
 * drive its animation mixer from PlayerFrame.speedYds. Nothing else needs to
 * change, because Players.tsx only sets group position and rotation.y.
 */

const GEOM = {
  torso: new THREE.CapsuleGeometry(0.27, 0.62, 6, 16),
  shoulder: new THREE.CapsuleGeometry(0.19, 0.46, 4, 12),
  leg: new THREE.CapsuleGeometry(0.115, 0.52, 4, 10),
  arm: new THREE.CapsuleGeometry(0.085, 0.44, 4, 8),
  helmet: new THREE.SphereGeometry(0.215, 20, 14),
  face: new THREE.SphereGeometry(0.145, 14, 10),
  facemask: new THREE.BoxGeometry(0.24, 0.09, 0.1),
  numberPlate: new THREE.PlaneGeometry(0.52, 0.52),
} as const;

/** Washington Huskies look: purple jersey + gold helmet/pants on offense, gold jersey + purple helmet/pants on defense. */
const TEAM_LOOK: Record<TeamSide, { helmet: string; pants: string; facemask: string }> = {
  offense: { helmet: HUSKIES_GOLD, pants: HUSKIES_GOLD, facemask: HUSKIES_DARK },
  defense: { helmet: HUSKIES_PURPLE, pants: '#3b2a63', facemask: HUSKIES_DARK },
};

const SKIN_TONES = ['#f1c27d', '#e0ac69', '#c68642', '#a86b3c', '#8d5524', '#f5d0a9'];

function skinFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return SKIN_TONES[hash % SKIN_TONES.length];
}

const LABEL_HEIGHT_YDS = 0.46;
const LABEL_Y_YDS = 2.78;

export interface PlayerFigureProps {
  track: PlayerTrack;
  /** Show the floating position label above the player (off in game mode). */
  showLabel?: boolean;
}

export const PlayerFigure = forwardRef<THREE.Group, PlayerFigureProps>(function PlayerFigure({ track, showLabel = true }, ref) {
  const look = TEAM_LOOK[track.side];
  const skin = getBodyMaterial(skinFor(track.id), 0.8, 0);
  const jersey = getBodyMaterial(track.color, 0.7, 0.02);
  const pants = getBodyMaterial(look.pants, 0.8, 0.02);
  const helmet = getBodyMaterial(look.helmet, 0.32, 0.25);
  const facemask = getBodyMaterial(look.facemask, 0.5, 0.4);

  const number = track.number ?? 0;
  const plate = getNumberPlateMaterial(track.color, number);
  const labelTexture = showLabel ? getLabelTexture(track.label, track.color) : null;
  const labelWidth = LABEL_HEIGHT_YDS * labelAspect(track.label);

  return (
    <group
      ref={ref}
      position={[track.startPos[0], 0, track.startPos[1]]}
      rotation={[0, track.side === 'offense' ? 0 : Math.PI, 0]}
    >
      {/* Legs */}
      <mesh geometry={GEOM.leg} material={pants} position={[-0.14, 0.46, 0]} />
      <mesh geometry={GEOM.leg} material={pants} position={[0.14, 0.46, 0]} />

      {/* Torso */}
      <mesh geometry={GEOM.torso} material={jersey} position={[0, 1.38, 0]} />

      {/* Shoulder pads */}
      <mesh geometry={GEOM.shoulder} material={jersey} position={[0, 1.68, 0]} rotation={[0, 0, Math.PI / 2]} />

      {/* Arms */}
      <mesh geometry={GEOM.arm} material={jersey} position={[-0.39, 1.36, 0]} rotation={[0, 0, 0.16]} />
      <mesh geometry={GEOM.arm} material={jersey} position={[0.39, 1.36, 0]} rotation={[0, 0, -0.16]} />

      {/* Jersey number decals, front and back */}
      <mesh geometry={GEOM.numberPlate} material={plate} position={[0, 1.4, 0.283]} />
      <mesh geometry={GEOM.numberPlate} material={plate} position={[0, 1.4, -0.283]} rotation={[0, Math.PI, 0]} />

      {/* Head and helmet */}
      <mesh geometry={GEOM.face} material={skin} position={[0, 2.0, 0.07]} />
      <mesh geometry={GEOM.helmet} material={helmet} position={[0, 2.06, -0.02]} />
      <mesh geometry={GEOM.facemask} material={facemask} position={[0, 1.94, 0.2]} />

      {/* Position label, always facing the camera */}
      {labelTexture ? (
        <sprite position={[0, LABEL_Y_YDS, 0]} scale={[labelWidth, LABEL_HEIGHT_YDS, 1]} renderOrder={2}>
          <spriteMaterial map={labelTexture} transparent depthWrite={false} />
        </sprite>
      ) : null}
    </group>
  );
});
