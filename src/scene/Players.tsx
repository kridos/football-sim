import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluateWithContact } from '../sim/contact';
import { playbackClock } from '../store/playbackClock';
import { usePlayStore } from '../store/playStore';
import { PlayerFigure } from './PlayerFigure';
import { animatePlayer } from './playerRig';

/**
 * All 22 players. Each figure is created once per player; the render loop
 * below samples evaluateWithContact(play, t) and writes group position /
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
    const frame = evaluateWithContact(play, playbackClock.getTime());
    const dt = Math.min(delta, 0.1);
    for (const player of frame.players) {
      const group = groups.current.get(player.id);
      if (!group) continue;
      group.position.set(player.x, player.y, player.z);

      animatePlayer(group, player, phases.current, dt, frame.time, frame.snapTime);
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
