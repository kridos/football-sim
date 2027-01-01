import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HUSKIES_GOLD_BRIGHT, HUSKIES_PURPLE } from '../data/teams';
import { FootballMesh } from '../scene/Football';
import { PlayerFigure } from '../scene/PlayerFigure';
import { animatePlayer } from '../scene/playerRig';
import { RoutePreview } from '../scene/RoutePreview';
import { World } from '../scene/Scene';
import { getBodyMaterial, getFabricMaterial } from '../scene/textures';
import { applyEasing } from '../sim/easing';
import { METERS_TO_YARDS } from '../sim/units';
import { ballOnYard } from '../types/play';
import { GAME, type GamePhase, type GameRoleId, type GameSim, type GameSnapshot, type MoveInput } from './gameSim';
import { KickSim } from './kickSim';

type AnySim = GameSim | KickSim;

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
  sim: AnySim;
  keysRef: RefObject<MoveInput>;
  /** Freeze the play while the mouse is not captured. */
  paused: boolean;
  view: GameView;
}

export type GameView = 'first' | 'third';

/** The camera is outside the helmet: you chose third person, or you are blocking. */
const isBehind = (snap: GameSnapshot, view: GameView): boolean =>
  snap.phase !== 'pre-snap' && (view === 'third' || snap.blocking);

/** Advances the simulation once per rendered frame, before anything reads it. */
function GameDriver({ sim, keysRef, paused }: Omit<GameSceneProps, 'view'>) {
  useFrame((_, delta) => {
    if (paused) return;
    sim.step(Math.min(delta, 0.1), keysRef.current);
  });
  return null;
}

/**
 * Behind the QB (jersey backs) before the snap, then a short 0.4 s move into the
 * player's eyes at about 1.9 m, looking along the aim. While a teammate has the
 * ball, the camera is behind your player instead, so you can see who to block.
 * Third person keeps it over his shoulder all the time.
 */
function CameraRig({ sim, view }: { sim: AnySim; view: GameView }) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const blend = useRef({ active: false, t: 0 });
  const prev = useRef<{ phase: GamePhase; behind: boolean }>({ phase: 'pre-snap', behind: false });

  useFrame((_, delta) => {
    const snap = sim.getSnapshot();
    const ctrl = snap.players.find((p) => p.id === snap.controlledId);
    const qb = snap.players.find((p) => p.id === 'qb');
    if (!ctrl) return;

    const yaw = snap.aimYaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let fov = 72;

    if (snap.blocking) {
      // Behind and above the player you control.
      _pos.set(ctrl.x - fx * 6, 3.6, ctrl.z - fz * 6);
      _tgt.set(ctrl.x + fx * 6, 1 + Math.sin(snap.aimPitch) * 6, ctrl.z + fz * 6);
      fov = 62;
    } else if (isBehind(snap, view)) {
      // Over the right shoulder, looking at the spot the aim points to, so the crosshair stays true.
      const drop = Math.tan(snap.aimPitch);
      const reach = Math.min(GAME.freeThrowMaxYds, Math.max(GAME.freeThrowMinYds, drop < -0.01 ? eyeY / -drop : 50));
      _pos.set(ctrl.x - fx * 5 - fz * 0.9, 3, ctrl.z - fz * 5 + fx * 0.9);
      _tgt.set(ctrl.x + fx * reach, Math.max(0, eyeY + drop * reach), ctrl.z + fz * reach);
      fov = 62;
    } else if (snap.phase !== 'pre-snap') {
      // The player's eyes.
      _pos.set(ctrl.x + fx * 0.12, eyeY, ctrl.z + fz * 0.12);
      const cp = Math.cos(snap.aimPitch);
      _tgt.set(_pos.x + fx * cp, _pos.y + Math.sin(snap.aimPitch), _pos.z + fz * cp);
    } else if (snap.meter) {
      // The kicker aims along the line the ball will take.
      _pos.set(snap.ball.x - fx * 10, 3.1, snap.ball.z - fz * 10);
      _tgt.set(snap.ball.x + fx * 20, 3 + Math.sin(snap.aimPitch + 0.05) * 20, snap.ball.z + fz * 20);
      fov = 60;
    } else if (!qb || sim.side === 'defense') {
      // Kicks and defense: behind the player you control, looking where he aims.
      _pos.set(ctrl.x - fx * 6.4, 3.1, ctrl.z - fz * 6.4);
      _tgt.set(ctrl.x + fx * 14, 1.3 + Math.sin(snap.aimPitch + 0.05) * 20, ctrl.z + fz * 14);
      fov = 60;
    } else {
      // Behind the QB: you see the backs of the jerseys.
      _pos.set(qb.x, 3.1, qb.z - 6.4);
      _tgt.set(qb.x, 1.3, qb.z + 14);
      fov = 60;
    }

    _mat.lookAt(_pos, _tgt, UP);
    _quat.setFromRotationMatrix(_mat);

    // The snap, and a change between the two live views, start a smooth camera move.
    const behind = isBehind(snap, view);
    const { phase, behind: wasBehind } = prev.current;
    if (phase !== 'pre-snap' ? wasBehind !== behind && snap.phase !== 'pre-snap' : snap.phase === 'live') {
      blend.current = { active: true, t: 0 };
      _fromPos.copy(camera.position);
      _fromQuat.copy(camera.quaternion);
    }
    prev.current = { phase: snap.phase, behind };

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
function GamePlayers({ sim, view }: { sim: AnySim; view: GameView }) {
  const tracks = useMemo(() => [...sim.play.offense, ...sim.play.defense], [sim]);
  const groups = useRef(new Map<string, THREE.Group>());
  const phases = useRef(new Map<string, number>());

  useFrame((_, delta) => {
    const snap = sim.getSnapshot();
    const dt = Math.min(delta, 0.1);
    for (const p of snap.players) {
      const g = groups.current.get(p.id);
      if (!g) continue;
      g.position.set(p.x, 0, p.z);
      // In first person the camera is inside the controlled player's helmet.
      g.visible = !(snap.phase !== 'pre-snap' && !isBehind(snap, view) && p.id === snap.controlledId);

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

/** A ring on the grass: yellow under the defender you can block, green once you have him, white under the one to read or cover, or where to go. */
function BlockMarker({ sim }: { sim: AnySim }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const { blockId, blockLocked, option, players, phase, marker } = sim.getSnapshot();
    const id = blockId ?? option?.key;
    const foe = phase !== 'result' ? players.find((p) => p.id === id) ?? marker : null;
    mesh.visible = !!foe;
    if (!foe) return;
    mesh.position.set(foe.x, 0.04, foe.z);
    (mesh.material as THREE.MeshBasicMaterial).color.set(blockLocked ? '#34d399' : blockId ? '#fcd34d' : '#ffffff');
  });
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.6, 0.78, 40]} />
      <meshBasicMaterial transparent opacity={0.9} depthWrite={false} />
    </mesh>
  );
}

/** The football and its flight trail. */
function GameBallView({ sim, role, view }: { sim: AnySim; role: GameRoleId; view: GameView }) {
  const ballRef = useRef<THREE.Group>(null);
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
      const hideInHand = roleRef.current === 'qb' && snap.holderId === 'qb' && !isBehind(snap, view) && !preSnap;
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
function FirstPersonHands({ sim, view }: { sim: AnySim; view: GameView }) {
  const camera = useThree((state) => state.camera);
  const groupRef = useRef<THREE.Group>(null);
  const sleeve = useMemo(() => getFabricMaterial(HUSKIES_PURPLE), []);
  const glove = useMemo(() => getBodyMaterial('#e9e6df', 0.7, 0), []);
  const skin = useMemo(() => getBodyMaterial('#8f5a35', 0.55, 0), []);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const snap = sim.getSnapshot();
    const show = snap.role === 'qb' && snap.holderId === 'qb' && !isBehind(snap, view) && snap.phase === 'live';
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

export function GameScene({ sim, keysRef, paused, view }: GameSceneProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      shadows
      camera={{ fov: 60, near: 0.05, far: 700, position: [0, 3.1, -9] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <World ballOn={ballOnYard(sim.play)} />
      <GameDriver sim={sim} keysRef={keysRef} paused={paused} />
      <CameraRig sim={sim} view={view} />
      <GamePlayers sim={sim} view={view} />
      {/* Defenders do not get to see where the routes go. */}
      {sim.side === 'defense' || sim instanceof KickSim ? null : (
        <RoutePreview play={sim.play} getTime={() => sim.getSnapshot().time} receiversOnly />
      )}
      <BlockMarker sim={sim} />
      <GameBallView sim={sim} role={sim.role} view={view} />
      <FirstPersonHands sim={sim} view={view} />
    </Canvas>
  );
}
