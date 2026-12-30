import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluatePlayAtTime } from '../sim/evaluate';
import { playbackClock } from '../store/playbackClock';
import { usePlayStore } from '../store/playStore';
import { PlayerFigure } from './PlayerFigure';
import { advanceRunPhase, applyRigPose, type RigJoints } from './playerRig';

/**
 * All 22 players. Each figure is created once per player; the render loop
 * below samples evaluatePlayAtTime(play, t) and writes group position /
 * rotation and the run-cycle joint poses directly from each player's speed.
 * No React state changes happen per frame.
 */
export function Players() {
  const offense = usePlayStore((state) => state.play.offense);
  const defense = usePlayStore((state) => state.play.defense);
  const tracks = useMemo(() => [...offense, ...defense], [offense, defense]);
  const groups = useRef(new Map<string, THREE.Group>());
  const phases = useRef(new Map<string, number>());

  useFrame((_, delta) => {
    const { play } = usePlayStore.getState();
    const frame = evaluatePlayAtTime(play, playbackClock.getTime());
    const dt = Math.min(delta, 0.1);
    for (const player of frame.players) {
      const group = groups.current.get(player.id);
      if (!group) continue;
      group.position.set(player.x, player.y, player.z);
      group.rotation.y = player.yaw;

      const rig = group.userData.rig as RigJoints | undefined;
      if (!rig) continue;
      const phase = advanceRunPhase(phases.current.get(player.id) ?? 0, player.speedYds, dt);
      phases.current.set(player.id, phase);
      applyRigPose(rig, player.speedYds, phase);
    }
  });

  return (
    <>
      {tracks.map((track) => (
        <PlayerFigure
          key={track.id}
          track={track}
          ref={(group) => {
            if (group) groups.current.set(track.id, group);
            else groups.current.delete(track.id);
          }}
        />
      ))}
    </>
  );
}
