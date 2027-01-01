import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TEAM_GOLD_BRIGHT, TEAM_PURPLE } from '../data/teams';
import { FIELD } from '../sim/units';

/**
 * Night stadium: sky with stars, stepped concrete stands on four sides with an
 * instanced 3D crowd, LED boards along the walls, and floodlight towers.
 * Everything is procedural, so there is nothing to download, and the crowd and
 * the steps each take one or two draw calls.
 */

const ROWS = 30;
const ROW_DEPTH = 0.95;
const ROW_RISE = 0.6;
const FRONT_Y = 1.7;
const SEAT_WIDTH = 0.72;

interface StandSpec {
  length: number;
  position: [number, number, number];
  rotationY: number;
}

const wallX = FIELD.halfWidthYds + 7;
const STANDS: StandSpec[] = [
  { length: 136, position: [wallX, 0, 50], rotationY: Math.PI / 2 },
  { length: 136, position: [-wallX, 0, 50], rotationY: -Math.PI / 2 },
  { length: 2 * wallX, position: [0, 0, 118], rotationY: 0 },
  { length: 2 * wallX, position: [0, 0, -18], rotationY: Math.PI },
];

/** Small seeded generator, so the crowd is the same on every visit. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const SHIRTS = ['#55308f', '#55308f', '#55308f', '#5d3f9a', '#c4a666', '#c4a666', '#d9d4c5', '#23232b', '#33395a', '#8a2f36'];
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e', '#f5d0a9'];

function standMatrix(stand: StandSpec): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(stand.rotationY).setPosition(...stand.position);
}

function Steps() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const local = new THREE.Matrix4();
    let i = 0;
    for (const stand of STANDS) {
      const base = standMatrix(stand);
      for (let row = 0; row < ROWS; row += 1) {
        const top = FRONT_Y + row * ROW_RISE;
        // Each row gets wider toward the back, which closes the corners of the bowl.
        local.makeScale(stand.length + row * ROW_DEPTH * 2, top, ROW_DEPTH).setPosition(0, top / 2, (row + 0.5) * ROW_DEPTH);
        mesh.setMatrixAt(i, local.premultiply(base));
        i += 1;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, STANDS.length * ROWS]}>
      <boxGeometry />
      <meshStandardMaterial color="#4a4d57" roughness={0.95} />
    </instancedMesh>
  );
}

function Crowd() {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);

  const people = useMemo(() => {
    const random = seeded(7);
    const matrices: THREE.Matrix4[] = [];
    const shirts: THREE.Color[] = [];
    const skins: THREE.Color[] = [];
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();
    for (const stand of STANDS) {
      const base = standMatrix(stand);
      for (let row = 0; row < ROWS; row += 1) {
        const length = stand.length + row * ROW_DEPTH * 1.6;
        const seats = Math.floor(length / SEAT_WIDTH);
        for (let seat = 0; seat < seats; seat += 1) {
          // Aisles every 24 seats, and a few empty seats.
          if (seat % 24 < 2 || random() < 0.07) continue;
          const standing = random() < 0.35 ? 0.28 : 0;
          const scale = 0.9 + random() * 0.22;
          const at = new THREE.Vector3(
            -length / 2 + (seat + 0.5 + (random() - 0.5) * 0.3) * SEAT_WIDTH,
            FRONT_Y + row * ROW_RISE + standing,
            (row + 0.45 + (random() - 0.5) * 0.25) * ROW_DEPTH,
          );
          // Local +Z points up the stand, so people turn around to face the field.
          quat.setFromEuler(euler.set(0.08, Math.PI + (random() - 0.5) * 0.7, (random() - 0.5) * 0.12));
          matrices.push(new THREE.Matrix4().compose(at, quat, new THREE.Vector3(scale, scale, scale)).premultiply(base));
          const shade = 0.7 + random() * 0.5;
          shirts.push(new THREE.Color(SHIRTS[Math.floor(random() * SHIRTS.length)]).multiplyScalar(shade));
          skins.push(new THREE.Color(SKIN[Math.floor(random() * SKIN.length)]).multiplyScalar(0.8));
        }
      }
    }
    return { matrices, shirts, skins };
  }, []);

  const geometry = useMemo(() => {
    const torso = new THREE.CylinderGeometry(0.24, 0.17, 0.62, 5).scale(1, 1, 0.65).translate(0, 0.33, 0);
    const legs = new THREE.BoxGeometry(0.34, 0.2, 0.42).translate(0, 0.08, 0.16);
    const body = mergeGeometries([torso, legs])!;
    const head = new THREE.SphereGeometry(0.125, 6, 4).translate(0, 0.79, 0.02);
    return { body, head };
  }, []);

  useLayoutEffect(() => {
    for (const [mesh, colors] of [[bodies.current, people.shirts], [heads.current, people.skins]] as const) {
      if (!mesh) continue;
      people.matrices.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, colors[i]);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [people]);

  useEffect(
    () => () => {
      geometry.body.dispose();
      geometry.head.dispose();
    },
    [geometry],
  );

  const count = people.matrices.length;
  return (
    <>
      <instancedMesh ref={bodies} args={[geometry.body, undefined, count]}>
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={heads} args={[geometry.head, undefined, count]}>
        <meshLambertMaterial />
      </instancedMesh>
    </>
  );
}

/** Glowing advertising board along the front of a stand. */
function LedBoards() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = TEAM_PURPLE;
    ctx.fillRect(0, 0, 2048, 96);
    ctx.font = '900 44px "Arial Black", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ['GO FROST HOUNDS', 'CHALK & TURF', 'GO FROST HOUNDS', 'DEFENSE'].forEach((text, i) => {
      ctx.fillStyle = i % 2 ? '#ffffff' : TEAM_GOLD_BRIGHT;
      ctx.fillText(text, 256 + i * 512, 50, 440);
    });
    // Visible LED pixels up close.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = 0; x < 2048; x += 4) ctx.fillRect(x, 0, 1, 96);
    for (let y = 0; y < 96; y += 4) ctx.fillRect(0, y, 2048, 1);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <>
      {STANDS.map((stand, i) => (
        <group key={i} position={stand.position} rotation={[0, stand.rotationY, 0]}>
          <mesh position={[0, 0.85, -0.12]}>
            <boxGeometry args={[stand.length, 1.7, 0.2]} />
            <meshStandardMaterial color="#1b1d26" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.72, -0.24]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[stand.length, 1.0]} />
            <meshBasicMaterial map={texture} color={[0.85, 0.85, 0.85]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function FloodlightTower({ x, z }: { x: number; z: number }) {
  const lamps = useRef<THREE.InstancedMesh>(null);
  const COLS = 9;
  const LAMP_ROWS = 4;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < COLS * LAMP_ROWS; i += 1) {
      const col = (i % COLS) - (COLS - 1) / 2;
      const row = Math.floor(i / COLS) - (LAMP_ROWS - 1) / 2;
      lamps.current?.setMatrixAt(i, m.makeTranslation(col * 1.15, row * 1.2, 0.32));
    }
    if (lamps.current) lamps.current.instanceMatrix.needsUpdate = true;
  }, []);
  // Each head points at the middle of the field.
  const yaw = Math.atan2(-x, 50 - z);
  return (
    <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, 19, -0.6]}>
        <cylinderGeometry args={[0.4, 0.9, 38, 10]} />
        <meshStandardMaterial color="#2a2e38" roughness={0.5} metalness={0.6} />
      </mesh>
      <group position={[0, 39, 0]} rotation={[0.45, 0, 0]}>
        <mesh>
          <boxGeometry args={[11, 5.2, 0.4]} />
          <meshStandardMaterial color="#1c1f27" roughness={0.6} metalness={0.5} />
        </mesh>
        <instancedMesh ref={lamps} args={[undefined, undefined, COLS * LAMP_ROWS]} frustumCulled={false}>
          <sphereGeometry args={[0.42, 10, 8]} />
          {/* Brighter than white, so the bloom pass picks it up. */}
          <meshBasicMaterial color={[9, 8.6, 7.6]} fog={false} />
        </instancedMesh>
      </group>
    </group>
  );
}

function NightSky() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0, '#04060f');
    g.addColorStop(0.3, '#0a1226');
    g.addColorStop(0.46, '#141d38');
    g.addColorStop(0.5, '#262c48');
    g.addColorStop(1, '#0a0d16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2048, 1024);
    const random = seeded(11);
    for (let i = 0; i < 700; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.5})`;
      const r = random() < 0.1 ? 1.6 : 0.8;
      ctx.fillRect(random() * 2048, random() * 400, r, r);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[0, 0, 50]} renderOrder={-10}>
      <sphereGeometry args={[460, 32, 20]} />
      <meshBasicMaterial map={texture} side={THREE.BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
}

export function Stadium() {
  return (
    <group>
      <NightSky />
      <Steps />
      <Crowd />
      <LedBoards />
      <FloodlightTower x={-62} z={-30} />
      <FloodlightTower x={62} z={-30} />
      <FloodlightTower x={-62} z={130} />
      <FloodlightTower x={62} z={130} />
    </group>
  );
}
