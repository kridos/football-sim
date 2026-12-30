import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluatePlayAtTime } from '../sim/evaluate';
import { playbackClock } from '../store/playbackClock';
import { usePlayStore } from '../store/playStore';
import { PlayerFigure } from './PlayerFigure';

/**
 * All 22 players. Each mesh is created once per player; the render loop below
 * samples evaluatePlayAtTime(play, t) and writes group position / rotation
 * directly. No React state changes happen per frame.
 */
export function Players() {
  const offense = usePlayStore((state) => state.play.offense);
  const defense = usePlayStore((state) => state.play.defense);
  const tracks = useMemo(() => [...offense, ...defense], [offense, defense]);
  const groups = useRef(new Map<string, THREE.Group>());

  useFrame(() => {
    const { play } = usePlayStore.getState();
    const frame = evaluatePlayAtTime(play, playbackClock.getTime());
    for (const player of frame.players) {
      const group = groups.current.get(player.id);
      if (!group) continue;
      group.position.set(player.x, player.y, player.z);
      group.rotation.y = player.yaw;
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
