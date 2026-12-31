import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playBallAt } from '../sim/playBall';
import { playbackClock } from '../store/playbackClock';
import { usePlayStore } from '../store/playStore';
import { FootballMesh } from './Football';

const FORWARD = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _spin = new THREE.Quaternion();

/** The football in the Studio replay: snap, throw, handoff or kick. */
export function StudioBall() {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const group = ref.current;
    if (!group) return;
    const { play } = usePlayStore.getState();
    const t = playbackClock.getTime();
    const ball = playBallAt(play, t);
    group.position.set(...ball.position);
    group.quaternion.identity();
    if (!ball.flying) return;
    const next = playBallAt(play, t + 0.02).position;
    _dir.set(next[0] - ball.position[0], next[1] - ball.position[1], next[2] - ball.position[2]);
    if (_dir.lengthSq() < 1e-10) return;
    group.quaternion.setFromUnitVectors(FORWARD, _dir.normalize());
    group.quaternion.multiply(_spin.setFromAxisAngle(FORWARD, t * 40));
  });
  return (
    <group ref={ref}>
      <FootballMesh />
    </group>
  );
}
