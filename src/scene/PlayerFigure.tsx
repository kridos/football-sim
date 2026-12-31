import { Suspense, forwardRef, useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { HUSKIES_PURPLE } from '../data/teams';
import type { PlayerTrack, TeamSide } from '../types/play';
import { RealPlayer } from './RealPlayer';
import { isLineman, type RigJoints } from './playerRig';
import { getContactShadowMaterial, getLabelTexture, labelAspect } from './textures';

/**
 * One football player: the Blender model in team colors, a contact shadow and a position label.
 * Scene units are yards. Players.tsx and GameScene.tsx call animatePlayer(group, player, ...)
 * each frame, so all movement comes from the player's real speed in the simulation.
 *
 * Local forward is +Z. rotation.y = 0 faces downfield (+Z).
 */

const contactShadow = new THREE.CircleGeometry(0.62, 24).rotateX(-Math.PI / 2);

/** Washington Huskies look: purple jersey + gold helmet/pants on offense, gold jersey + purple helmet/pants on defense. */
const TEAM_LOOK: Record<TeamSide, { helmet: string; pants: string; facemask: string; stripe: string; sock: string; glove: string }> = {
  offense: { helmet: '#a98f4e', pants: '#a5803a', facemask: '#2b1a52', stripe: HUSKIES_PURPLE, sock: '#3c2470', glove: '#e9e6df' },
  defense: { helmet: '#33196b', pants: '#33205e', facemask: '#c9b26a', stripe: '#c9b26a', sock: '#e4dfd0', glove: '#1c1c22' },
};

/** Body shape by position: [width, height, depth]. Linemen are wide, corners and receivers are lean. */
function buildFor(label: string): [number, number, number] {
  if (isLineman(label)) return [1.17, 1.02, 1.24];
  if (/^(TE|LB|FS|SS|PP|LW|RW)/.test(label)) return [1.04, 1, 1.06];
  if (/^(WR|CB|KR|PR|K$|P$|G\d)/.test(label)) return [0.94, 0.98, 0.94];
  return [1, 1, 1];
}

const WHITE = '#e8e8e4';
const BLACK = '#0b0b0d';
const SKIN_TONES = ['#c98f62', '#b0764a', '#8f5a35', '#6f4326', '#4f2f1b', '#d8a57c'];

function hashOf(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash;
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
  const hash = hashOf(track.id);
  const skin = SKIN_TONES[hash % SKIN_TONES.length];
  const build = buildFor(track.label);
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

  return (
    <group
      ref={setRoot}
      position={[track.startPos[0], 0, track.startPos[1]]}
      rotation={[0, track.side === 'offense' ? 0 : Math.PI, 0]}
    >
      {/* Soft dark patch where the feet meet the grass */}
      <mesh geometry={contactShadow} material={getContactShadowMaterial()} position={[0, 0.02, 0]} renderOrder={1} />
      <group scale={build}>
        <Suspense fallback={null}>
          <RealPlayer
            rig={rig}
            colors={{
              jersey: track.color, number: track.number ?? 0, helmet: look.helmet, stripe: look.stripe, facemask: look.facemask,
              pants: look.pants, sock: look.sock, glove: look.glove, shoe: hash % 3 === 0 ? WHITE : BLACK, skin,
            }}
          />
        </Suspense>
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
