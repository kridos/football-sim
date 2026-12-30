import { forwardRef, useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { HUSKIES_DARK, HUSKIES_GOLD, HUSKIES_PURPLE } from '../data/teams';
import type { PlayerTrack, TeamSide } from '../types/play';
import type { RigJoints } from './playerRig';
import {
  getBodyMaterial,
  getHelmetMaterial,
  getLabelTexture,
  getNumberPlateMaterial,
  labelAspect,
} from './textures';

/**
 * Articulated football player built from shared Three.js primitives.
 * Scene units are yards, so sizes are given in yards: a 6 ft 3 in player is
 * about 2.1 yards tall.
 *
 * The figure is a hierarchy of joint groups (hips, knees, ankles, shoulders,
 * elbows, torso, head). Nothing here animates by itself: Players.tsx and
 * GameScene.tsx call applyRigPose(group.userData.rig, speed, phase) each
 * frame, so running, backpedaling, and the idle sway all come from the
 * player's real speed in the simulation.
 *
 * Local forward is +Z. rotation.y = 0 faces downfield (+Z).
 */

const PELVIS_Y = 1.08;
const HIP_X = 0.125;
const SHOULDER_X = 0.38;

const GEO = {
  pelvis: new THREE.CapsuleGeometry(0.2, 0.1, 4, 12),
  torso: new THREE.CapsuleGeometry(0.235, 0.22, 6, 16),
  shoulderPads: new THREE.CapsuleGeometry(0.16, 0.38, 6, 14),
  neck: new THREE.CylinderGeometry(0.085, 0.1, 0.12, 12),
  thigh: new THREE.CapsuleGeometry(0.11, 0.34, 4, 12),
  shin: new THREE.CapsuleGeometry(0.085, 0.34, 4, 12),
  shoe: new THREE.BoxGeometry(0.15, 0.1, 0.3),
  sole: new THREE.BoxGeometry(0.16, 0.035, 0.32),
  sleeve: new THREE.CapsuleGeometry(0.095, 0.18, 4, 10),
  forearm: new THREE.CapsuleGeometry(0.07, 0.22, 4, 10),
  hand: new THREE.SphereGeometry(0.078, 12, 10),
  face: new THREE.SphereGeometry(0.14, 16, 12),
  helmet: new THREE.SphereGeometry(0.215, 24, 16),
  helmetStripe: new THREE.TorusGeometry(0.216, 0.02, 6, 28, Math.PI),
  maskBar: new THREE.BoxGeometry(1, 1, 1),
  numberPlate: new THREE.PlaneGeometry(0.6, 0.6),
} as const;

/** Washington Huskies look: purple jersey + gold helmet/pants on offense, gold jersey + purple helmet/pants on defense. */
const TEAM_LOOK: Record<TeamSide, { helmet: string; pants: string; facemask: string; stripe: string }> = {
  offense: { helmet: HUSKIES_GOLD, pants: HUSKIES_GOLD, facemask: HUSKIES_DARK, stripe: HUSKIES_PURPLE },
  defense: { helmet: HUSKIES_PURPLE, pants: '#3b2a63', facemask: HUSKIES_DARK, stripe: HUSKIES_GOLD },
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

export const PlayerFigure = forwardRef<THREE.Group, PlayerFigureProps>(function PlayerFigure(
  { track, showLabel = true },
  ref,
) {
  const look = TEAM_LOOK[track.side];
  const skin = getBodyMaterial(skinFor(track.id), 0.75, 0);
  const jersey = getBodyMaterial(track.color, 0.68, 0.02);
  const pants = getBodyMaterial(look.pants, 0.78, 0.02);
  const helmet = getHelmetMaterial(look.helmet);
  const facemask = getBodyMaterial(look.facemask, 0.4, 0.6);
  const stripe = getBodyMaterial(look.stripe, 0.5, 0.1);
  const cleat = getBodyMaterial('#18181b', 0.55, 0.08);
  const sole = getBodyMaterial('#f4f4f5', 0.6, 0);

  const number = track.number ?? 0;
  const plate = getNumberPlateMaterial(track.color, number);
  const labelTexture = showLabel ? getLabelTexture(track.label, track.color) : null;
  const labelWidth = LABEL_HEIGHT_YDS * labelAspect(track.label);

  const rig = useMemo(() => ({} as RigJoints), []);
  const rootRef = useRef<THREE.Group | null>(null);
  const setRoot = useCallback(
    (group: THREE.Group | null) => {
      rootRef.current = group;
      if (group) group.userData.rig = rig;
      if (typeof ref === 'function') ref(group);
      else if (ref) ref.current = group;
    },
    [ref, rig],
  );

  const maskBar = (size: [number, number, number], position: [number, number, number]) => (
    <mesh geometry={GEO.maskBar} material={facemask} position={position} scale={size} />
  );

  return (
    <group
      ref={setRoot}
      position={[track.startPos[0], 0, track.startPos[1]]}
      rotation={[0, track.side === 'offense' ? 0 : Math.PI, 0]}
    >
      <group ref={(g) => { if (g) rig.body = g; }}>
        <group position={[0, PELVIS_Y, 0]}>
          {/* Hips */}
          <mesh geometry={GEO.pelvis} material={pants} castShadow />

          {/* +X leg */}
          <group ref={(g) => { if (g) rig.legPos = g; }} position={[HIP_X, 0, 0]}>
            <mesh geometry={GEO.thigh} material={pants} position={[0, -0.25, 0]} castShadow />
            <group ref={(g) => { if (g) rig.kneePos = g; }} position={[0, -0.5, 0]}>
              <mesh geometry={GEO.shin} material={pants} position={[0, -0.24, 0]} castShadow />
              <group ref={(g) => { if (g) rig.anklePos = g; }} position={[0, -0.48, 0]}>
                <mesh geometry={GEO.shoe} material={cleat} position={[0, -0.035, 0.05]} castShadow />
                <mesh geometry={GEO.sole} material={sole} position={[0, -0.085, 0.05]} />
              </group>
            </group>
          </group>

          {/* -X leg */}
          <group ref={(g) => { if (g) rig.legNeg = g; }} position={[-HIP_X, 0, 0]}>
            <mesh geometry={GEO.thigh} material={pants} position={[0, -0.25, 0]} castShadow />
            <group ref={(g) => { if (g) rig.kneeNeg = g; }} position={[0, -0.5, 0]}>
              <mesh geometry={GEO.shin} material={pants} position={[0, -0.24, 0]} castShadow />
              <group ref={(g) => { if (g) rig.ankleNeg = g; }} position={[0, -0.48, 0]}>
                <mesh geometry={GEO.shoe} material={cleat} position={[0, -0.035, 0.05]} castShadow />
                <mesh geometry={GEO.sole} material={sole} position={[0, -0.085, 0.05]} />
              </group>
            </group>
          </group>

          {/* Upper body */}
          <group ref={(g) => { if (g) rig.torso = g; }}>
            <mesh geometry={GEO.torso} material={jersey} position={[0, 0.3, 0]} castShadow />
            <mesh
              geometry={GEO.shoulderPads}
              material={jersey}
              position={[0, 0.55, 0]}
              rotation={[0, 0, Math.PI / 2]}
              castShadow
            />

            {/* Jersey number decals, chest and back */}
            <mesh geometry={GEO.numberPlate} material={plate} position={[0, 0.36, 0.248]} />
            <mesh
              geometry={GEO.numberPlate}
              material={plate}
              position={[0, 0.36, -0.248]}
              rotation={[0, Math.PI, 0]}
            />

            {/* Neck, head and helmet */}
            <mesh geometry={GEO.neck} material={skin} position={[0, 0.68, 0]} />
            <group ref={(g) => { if (g) rig.head = g; }} position={[0, 0.72, 0]}>
              <mesh geometry={GEO.face} material={skin} position={[0, 0.04, 0.045]} />
              <mesh
                geometry={GEO.helmet}
                material={helmet}
                position={[0, 0.09, -0.01]}
                scale={[1, 1, 1.08]}
                castShadow
              />
              <mesh
                geometry={GEO.helmetStripe}
                material={stripe}
                position={[0, 0.09, -0.01]}
                rotation={[0, Math.PI / 2, 0]}
                scale={[1, 1, 1.08]}
              />
              {/* Facemask bars */}
              {maskBar([0.25, 0.024, 0.024], [0, 0.115, 0.195])}
              {maskBar([0.24, 0.022, 0.022], [0, 0.04, 0.212])}
              {maskBar([0.2, 0.022, 0.022], [0, -0.025, 0.19])}
              {maskBar([0.022, 0.17, 0.022], [0.112, 0.045, 0.178])}
              {maskBar([0.022, 0.17, 0.022], [-0.112, 0.045, 0.178])}
            </group>

            {/* +X arm */}
            <group ref={(g) => { if (g) rig.armPos = g; }} position={[SHOULDER_X, 0.53, 0]}>
              <mesh geometry={GEO.sleeve} material={jersey} position={[0, -0.16, 0]} castShadow />
              <group ref={(g) => { if (g) rig.elbowPos = g; }} position={[0, -0.32, 0]}>
                <mesh geometry={GEO.forearm} material={skin} position={[0, -0.15, 0]} castShadow />
                <mesh geometry={GEO.hand} material={skin} position={[0, -0.34, 0]} castShadow />
              </group>
            </group>

            {/* -X arm */}
            <group ref={(g) => { if (g) rig.armNeg = g; }} position={[-SHOULDER_X, 0.53, 0]}>
              <mesh geometry={GEO.sleeve} material={jersey} position={[0, -0.16, 0]} castShadow />
              <group ref={(g) => { if (g) rig.elbowNeg = g; }} position={[0, -0.32, 0]}>
                <mesh geometry={GEO.forearm} material={skin} position={[0, -0.15, 0]} castShadow />
                <mesh geometry={GEO.hand} material={skin} position={[0, -0.34, 0]} castShadow />
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* Position label, always facing the camera */}
      {labelTexture ? (
        <sprite position={[0, LABEL_Y_YDS, 0]} scale={[labelWidth, LABEL_HEIGHT_YDS, 1]} renderOrder={2}>
          <spriteMaterial map={labelTexture} transparent depthWrite={false} />
        </sprite>
      ) : null}
    </group>
  );
});
