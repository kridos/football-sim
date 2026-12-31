import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HUSKIES_GOLD_BRIGHT, HUSKIES_PURPLE } from '../data/teams';
import { FootballMesh } from '../scene/Football';
import { PlayerFigure } from '../scene/PlayerFigure';
import { animatePlayer } from '../scene/playerRig';
import { World } from '../scene/Scene';
import { getBodyMaterial, getFabricMaterial } from '../scene/textures';
import { applyEasing } from '../sim/easing';
import { METERS_TO_YARDS } from '../sim/units';
import { ballOnYard } from '../types/play';
import { GAME, type GamePhase, type GameRoleId, type GameSim, type MoveInput } from './gameSim';

export type CameraMode = 'first' | 'behind' | 'all22' | 'sideline';

export const CAMERA_MODES: { id: CameraMode; label: string }[] = [
  { id: 'first', label: 'First-person' },
  { id: 'behind', label: 'Behind QB' },
  { id: 'all22', label: 'All-22' },
  { id: 'sideline', label: 'Sideline' },
];

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD_Z = new THREE.Vector3(0, 0, 1);
const eyeY = GAME.eyeHeightM * METERS_TO_YARDS;

const _pos = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat = new THREE.Matrix4();
const _fromPos = new THREE.Vector3();
const _fromQuat = new THREE.Quaternion();
const _dir = new THREE.Vector3();

export interface GameSceneProps {
  sim: GameSim;
  cameraMode: CameraMode;
  keysRef: RefObject<MoveInput>;
  /** Freeze the play while the mouse is not captured. */
  paused: boolean;
}

/** Advances the simulation once per rendered frame, before anything reads it. */
function GameDriver({ sim, keysRef, paused }: Omit<GameSceneProps, 'cameraMode'>) {
  useFrame((_, delta) => {
    if (paused) return;
    sim.step(Math.min(delta, 0.1), keysRef.current);
  });
  return null;
}

/**
 * Moves the camera every frame:
 *  - first-person: behind the QB (jersey backs) before the snap, then a short
 *    0.4 s move into the QB's eyes at about 1.9 m, looking where the mouse aims
 *  - behind / all22 / sideline: fixed styles for watching the play
 */
function CameraRig({ sim, cameraMode }: { sim: GameSim; cameraMode: CameraMode }) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const blend = useRef({ active: false, t: 0 });
  const prev = useRef<{ phase: GamePhase; mode: CameraMode }>({ phase: 'pre-snap', mode: cameraMode });

  useFrame((_, delta) => {
    const snap = sim.getSnapshot();
    const ctrl = snap.players.find((p) => p.id === snap.controlledId);
    const qb = snap.players.find((p) => p.id === 'qb');
    if (!ctrl || !qb) return;

    const yaw = snap.aimYaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const ball = snap.ball;
    const ballFlying = ball.state === 'air';
    const focusX = ballFlying ? ball.x : ctrl.x;
    const focusZ = ballFlying ? ball.z : ctrl.z;
    let fov = 72;

    if (cameraMode === 'first' && snap.phase !== 'pre-snap') {
      // The QB's eyes.
      _pos.set(ctrl.x + fx * 0.12, eyeY, ctrl.z + fz * 0.12);
      const cp = Math.cos(snap.aimPitch);
      _tgt.set(_pos.x + Math.sin(yaw) * cp, _pos.y + Math.sin(snap.aimPitch), _pos.z + Math.cos(yaw) * cp);
      fov = 72;
    } else if (cameraMode === 'first') {
      // Behind the QB: you see the backs of the jerseys.
      _pos.set(qb.x, 3.1, qb.z - 6.4);
      _tgt.set(qb.x, 1.3, qb.z + 14);
      fov = 60;
    } else if (cameraMode === 'behind') {
      _pos.set(ctrl.x - fx * 6.6, 3.3, ctrl.z - fz * 6.6);
      _tgt.set(ctrl.x + fx * 14, 1.1, ctrl.z + fz * 14);
      fov = 56;
    } else if (cameraMode === 'all22') {
      _pos.set(focusX * 0.4, 27, focusZ - 21);
      _tgt.set(focusX, 0, focusZ + 1.5);
      fov = 45;
    } else {
      _pos.set(34, 6.5, focusZ - 1.0);
      _tgt.set(focusX, 1.0, focusZ + 0.5);
      fov = 40;
    }

    _mat.lookAt(_pos, _tgt, UP);
    _quat.setFromRotationMatrix(_mat);

    // The snap starts the smooth camera move from the pre-snap view to the live view.
    if (prev.current.phase === 'pre-snap' && snap.phase === 'live') {
      blend.current = { active: true, t: 0 };
      _fromPos.copy(camera.position);
      _fromQuat.copy(camera.quaternion);
    }
    if (prev.current.mode !== cameraMode) blend.current.active = false;
    prev.current = { phase: snap.phase, mode: cameraMode };

    if (blend.current.active) {
      blend.current.t = Math.min(1, blend.current.t + delta / GAME.snapMoveSeconds);
      const k = applyEasing('easeInOut', blend.current.t);
      camera.position.lerpVectors(_fromPos, _pos, k);
      camera.quaternion.slerpQuaternions(_fromQuat, _quat, k);
      if (blend.current.t >= 1) blend.current.active = false;
    } else {
      camera.position.copy(_pos);
      camera.quaternion.copy(_quat);
    }
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}

/** All 22 players. Positions come from the sim; no React re-render per frame. */
function GamePlayers({ sim, cameraMode }: { sim: GameSim; cameraMode: CameraMode }) {
  const tracks = useMemo(() => [...sim.play.offense, ...sim.play.defense], [sim]);
  const groups = useRef(new Map<string, THREE.Group>());
  const phases = useRef(new Map<string, number>());
  const modeRef = useRef(cameraMode);
  modeRef.current = cameraMode;

  useFrame((_, delta) => {
    const snap = sim.getSnapshot();
    const firstPerson = modeRef.current === 'first';
    const dt = Math.min(delta, 0.1);
    for (const p of snap.players) {
      const g = groups.current.get(p.id);
      if (!g) continue;
      g.position.set(p.x, 0, p.z);
      // After the snap the first-person camera is inside the controlled player's helmet.
      g.visible = !(firstPerson && snap.phase !== 'pre-snap' && p.id === snap.controlledId);

      animatePlayer(g, p, phases.current, dt, snap.time, snap.snapTime);
    }
  });

  return (
    <>
      {tracks.map((track) => (
        <PlayerFigure
          key={track.id}
          track={track}
          showLabel={false}
          ref={(group) => {
            if (group) groups.current.set(track.id, group);
            else groups.current.delete(track.id);
          }}
        />
      ))}
    </>
  );
}

/** The football and its flight trail. */
function GameBallView({ sim, cameraMode, role }: { sim: GameSim; cameraMode: CameraMode; role: GameRoleId }) {
  const ballRef = useRef<THREE.Group>(null);
  const modeRef = useRef(cameraMode);
  modeRef.current = cameraMode;
  const roleRef = useRef(role);
  roleRef.current = role;

  const trail = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GAME.trailMax * 3), 3));
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({ color: HUSKIES_GOLD_BRIGHT, transparent: true, opacity: 0.75 });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    return line;
  }, []);

  useEffect(
    () => () => {
      trail.geometry.dispose();
      (trail.material as THREE.Material).dispose();
    },
    [trail],
  );

  useFrame(() => {
    const snap = sim.getSnapshot();
    const ball = snap.ball;
    const group = ballRef.current;
    if (group) {
      // In first-person the ball in the QB's hand is drawn by FirstPersonHands.
      const preSnap = snap.phase === 'pre-snap';
      const hideInHand = modeRef.current === 'first' && roleRef.current === 'qb' && ball.state === 'held' && !preSnap;
      group.visible = !hideInHand;
      // Before the snap the ball is on the turf under the center.
      if (preSnap) group.position.set(0, 0.1, 0);
      else group.position.set(ball.x, ball.yYds, ball.z);
      if (ball.state === 'air' && ball.trailM.length >= 2) {
        const a = ball.trailM[ball.trailM.length - 2];
        const b = ball.trailM[ball.trailM.length - 1];
        _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (_dir.lengthSq() > 1e-12) group.quaternion.setFromUnitVectors(FORWARD_Z, _dir.normalize());
      } else {
        group.quaternion.identity();
      }
    }

    const attr = trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const count = ball.state === 'air' ? Math.min(ball.trailM.length, GAME.trailMax) : 0;
    for (let i = 0; i < count; i += 1) {
      const point = ball.trailM[i];
      attr.setXYZ(i, point[0] * METERS_TO_YARDS, point[1] * METERS_TO_YARDS, point[2] * METERS_TO_YARDS);
    }
    if (count > 0) attr.needsUpdate = true;
    trail.geometry.setDrawRange(0, count);
  });

  return (
    <>
      <group ref={ballRef} visible={false}>
        <FootballMesh />
      </group>
      <primitive object={trail} />
    </>
  );
}

/** The QB's arm and the football in the lower right of the first-person view. */
function FirstPersonHands({ sim, cameraMode }: { sim: GameSim; cameraMode: CameraMode }) {
  const camera = useThree((state) => state.camera);
  const groupRef = useRef<THREE.Group>(null);
  const modeRef = useRef(cameraMode);
  modeRef.current = cameraMode;
  const sleeve = useMemo(() => getFabricMaterial(HUSKIES_PURPLE), []);
  const glove = useMemo(() => getBodyMaterial('#e9e6df', 0.7, 0), []);
  const skin = useMemo(() => getBodyMaterial('#8f5a35', 0.55, 0), []);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const snap = sim.getSnapshot();
    const show = modeRef.current === 'first' && snap.role === 'qb' && snap.ball.state === 'held' && snap.phase === 'live';
    group.visible = show;
    if (!show) return;
    // Children are laid out in camera space: +X right, +Y up, -Z forward.
    group.position.copy(camera.position);
    group.quaternion.copy(camera.quaternion);
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* Forearm, coming up from the lower right */}
      <mesh material={sleeve} position={[0.66, -0.68, -0.6]} rotation={[-0.75, 0, 0.42]}>
        <capsuleGeometry args={[0.085, 0.26, 6, 18]} />
      </mesh>
      <mesh material={skin} position={[0.545, -0.52, -0.8]} rotation={[-0.85, 0, 0.5]}>
        <cylinderGeometry args={[0.043, 0.066, 0.32, 18]} />
      </mesh>
      <group position={[0.43, -0.37, -1.0]} rotation={[0.5, 0.5, 0.35]}>
        <FootballMesh />
        {/* Palm behind the ball, fingers across the laces */}
        <mesh material={glove} position={[0.075, -0.05, 0.02]} scale={[0.6, 1, 1.15]}>
          <sphereGeometry args={[0.062, 16, 12]} />
        </mesh>
        {[-0.045, -0.012, 0.021, 0.054].map((z, i) => (
          <mesh key={z} material={glove} position={[0.02, 0, z]} rotation={[0, 0, 0]}>
            <torusGeometry args={[0.1 - Math.abs(i - 1.5) * 0.002, 0.0135, 8, 18, 1.5]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export function GameScene({ sim, cameraMode, keysRef, paused }: GameSceneProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      shadows
      camera={{ fov: 60, near: 0.05, far: 700, position: [0, 3.1, -9] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <World ballOn={ballOnYard(sim.play)} />
      <GameDriver sim={sim} keysRef={keysRef} paused={paused} />
      <CameraRig sim={sim} cameraMode={cameraMode} />
      <GamePlayers sim={sim} cameraMode={cameraMode} />
      <GameBallView sim={sim} cameraMode={cameraMode} role={sim.role} />
      <FirstPersonHands sim={sim} cameraMode={cameraMode} />
    </Canvas>
  );
}
