import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { FIELD } from '../sim/units';

/**
 * Static stadium dressing around the field: gradient sky dome, perimeter
 * wall, tilted crowd stands on all four sides, and four floodlight towers.
 * Everything is procedural (Canvas textures, shared geometries), so it adds
 * no downloads and only a handful of draw calls.
 */

/** Sky gradient from zenith (canvas top = sphere top) to horizon and below. */
function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#1d4b8c');
  gradient.addColorStop(0.32, '#5f96cf');
  gradient.addColorStop(0.5, '#c6dcf0');
  gradient.addColorStop(0.54, '#8fa5a3');
  gradient.addColorStop(1, '#243530');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Tiled crowd: rows of seats with spectators. One tile covers 8 yards by 8
 * yards of stand, so each seat is about 0.6 yd wide and each row about 0.8 yd
 * deep (512 px / 8 yd = 64 px per yard).
 */
function createCrowdTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');

  // Concrete steps between seating rows.
  ctx.fillStyle = '#1f222c';
  ctx.fillRect(0, 0, size, size);

  const palette = ['#3a2466', '#8a7c5c', '#b8ab90', '#a9a69e', '#2f3445', '#6b7791', '#583f8c', '#2a2d3a', '#3a2466', '#8a7c5c'];
  const rowHeight = 48;
  const seatEvery = 40;
  for (let row = 0; row < size / rowHeight; row += 1) {
    const y = row * rowHeight;
    // Step shadow under each row.
    ctx.fillStyle = 'rgba(4, 6, 12, 0.8)';
    ctx.fillRect(0, y + rowHeight - 7, size, 7);
    for (let x = 0; x < size; x += seatEvery) {
      // Empty seat now and then.
      if (Math.random() < 0.1) {
        ctx.fillStyle = '#1f2430';
        ctx.beginPath();
        ctx.roundRect(x + 5, y + 14, 30, 30, 8);
        ctx.fill();
        continue;
      }
      const cx = x + seatEvery / 2 + (Math.random() - 0.5) * 5;
      const cy = y + 26 + (Math.random() - 0.5) * 4;
      // Shoulders / shirt.
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
      ctx.beginPath();
      ctx.roundRect(cx - 16, cy - 6, 32, 26, 11);
      ctx.fill();
      // Head.
      ctx.fillStyle = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#f5d0a9'][Math.floor(Math.random() * 5)];
      ctx.beginPath();
      ctx.arc(cx, cy - 12, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function SkyDome() {
  const texture = useMemo(() => createSkyTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[0, 0, 50]} renderOrder={-10}>
      <sphereGeometry args={[460, 32, 20]} />
      <meshBasicMaterial map={texture} side={THREE.BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
}

const STAND_DEPTH = 24;
const STAND_RISE = 15;
const STAND_FRONT_Y = 1.1;
const STAND_ANGLE = Math.atan2(STAND_RISE, STAND_DEPTH);

/**
 * One tilted seating slab. Local +X runs along the stands, local +Z goes up
 * and away from the field. The front edge sits at local z = 0.
 */
function Stand({
  length,
  position,
  rotationY,
  texture,
}: {
  length: number;
  position: [number, number, number];
  rotationY: number;
  texture: THREE.Texture;
}) {
  const rise = STAND_RISE;
  const centerY = STAND_FRONT_Y + (STAND_DEPTH / 2) * Math.sin(STAND_ANGLE);
  const centerZ = (STAND_DEPTH / 2) * Math.cos(STAND_ANGLE);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Seating slab */}
      <mesh position={[0, centerY, centerZ]} rotation={[-STAND_ANGLE, 0, 0]}>
        <boxGeometry args={[length, 0.8, STAND_DEPTH + 0.5]} />
        <meshStandardMaterial map={texture} color="#8b909d" roughness={0.95} metalness={0} />
      </mesh>
      {/* Front wall with a padded lower band */}
      <mesh position={[0, 0.75, -0.4]}>
        <boxGeometry args={[length, 1.5, 0.6]} />
        <meshStandardMaterial color="#17233b" roughness={0.85} metalness={0} />
      </mesh>
      {/* Back rim above the top row */}
      <mesh position={[0, STAND_FRONT_Y + rise + 1.1, STAND_DEPTH + 0.4]}>
        <boxGeometry args={[length, 2.2, 0.8]} />
        <meshStandardMaterial color="#2a3550" roughness={0.8} metalness={0.1} />
      </mesh>
    </group>
  );
}

function FloodlightTower({ position }: { position: [number, number, number] }) {
  const head = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#fffbe8',
        emissive: '#fff3c4',
        emissiveIntensity: 1.8,
        roughness: 0.4,
      }),
    [],
  );
  useEffect(() => () => head.dispose(), [head]);
  return (
    <group position={position}>
      <mesh position={[0, 15, 0]}>
        <cylinderGeometry args={[0.35, 0.55, 30, 10]} />
        <meshStandardMaterial color="#3a4150" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[0, 30.5, 0]}>
        <boxGeometry args={[9, 4.2, 0.8]} />
        <meshStandardMaterial color="#2b3140" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[0, 30.5, 0.5]} material={head}>
        <boxGeometry args={[8.2, 3.4, 0.2]} />
      </mesh>
    </group>
  );
}

export function Stadium() {
  const crowd = useMemo(() => createCrowdTexture(), []);
  useEffect(() => () => crowd.dispose(), [crowd]);

  const half = FIELD.halfWidthYds;
  // One 8 yd x 8 yd crowd tile.
  useEffect(() => {
    crowd.repeat.set(150 / 8, STAND_DEPTH / 8);
    crowd.needsUpdate = true;
  }, [crowd]);

  const wallX = half + 4.2;
  const standX = half + 5.2;

  return (
    <group>
      <SkyDome />

      {/* Perimeter wall around the field */}
      <mesh position={[-wallX, 0.6, 50]}>
        <boxGeometry args={[0.4, 1.2, 124]} />
        <meshStandardMaterial color="#17233b" roughness={0.85} />
      </mesh>
      <mesh position={[wallX, 0.6, 50]}>
        <boxGeometry args={[0.4, 1.2, 124]} />
        <meshStandardMaterial color="#17233b" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.6, -11.6]}>
        <boxGeometry args={[2 * wallX + 0.4, 1.2, 0.4]} />
        <meshStandardMaterial color="#17233b" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.6, 111.6]}>
        <boxGeometry args={[2 * wallX + 0.4, 1.2, 0.4]} />
        <meshStandardMaterial color="#17233b" roughness={0.85} />
      </mesh>

      {/* Side stands */}
      <Stand length={150} position={[standX, 0, 50]} rotationY={Math.PI / 2} texture={crowd} />
      <Stand length={150} position={[-standX, 0, 50]} rotationY={-Math.PI / 2} texture={crowd} />
      {/* End stands behind each end zone */}
      <Stand length={96} position={[0, 0, 113.2]} rotationY={0} texture={crowd} />
      <Stand length={96} position={[0, 0, -13.2]} rotationY={Math.PI} texture={crowd} />

      {/* Floodlights */}
      <FloodlightTower position={[-48, 0, -24]} />
      <FloodlightTower position={[48, 0, -24]} />
      <FloodlightTower position={[-48, 0, 124]} />
      <FloodlightTower position={[48, 0, 124]} />
    </group>
  );
}
