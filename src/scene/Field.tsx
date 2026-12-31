import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FIELD } from '../sim/units';
import { Grass } from './Grass';
import { FIELD_PLANE, createFieldTexture } from './fieldTexture';

/** Tiled grayscale noise used as a bump and roughness map, so the turf catches light like grass. */
function createGrassDetailTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i += 1) {
    // Clustered noise: mostly mid-bright with fine speckle.
    const v = 170 + Math.random() * 70 + (Math.random() < 0.08 ? -60 : 0);
    const c = Math.max(0, Math.min(255, Math.round(v)));
    image.data[i * 4] = c;
    image.data[i * 4 + 1] = c;
    image.data[i * 4 + 2] = c;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  // Fine blade streaks.
  for (let k = 0; k < 900; k += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 2 + Math.random() * 3);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(FIELD_PLANE.widthYds / 2.5, FIELD_PLANE.depthYds / 2.5);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function GoalPost({ z, color }: { z: number; color: string }) {
  const barY = FIELD.goalPostCrossbarYds;
  const uprightHeight = FIELD.goalPostHeightYds;
  const postHalf = FIELD.goalPostWidthYds / 2;
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.4 }),
    [color],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group position={[0, 0, z]}>
      {/* Gooseneck base */}
      <mesh position={[0, barY / 2, 0]} material={material} castShadow>
        <cylinderGeometry args={[0.09, 0.11, barY, 12]} />
      </mesh>
      {/* Crossbar */}
      <mesh position={[0, barY, 0]} rotation={[0, 0, Math.PI / 2]} material={material} castShadow>
        <cylinderGeometry args={[0.085, 0.085, FIELD.goalPostWidthYds, 12]} />
      </mesh>
      {/* Uprights */}
      {[-postHalf, postHalf].map((x) => (
        <mesh key={x} position={[x, barY + uprightHeight / 2, 0]} material={material} castShadow>
          <cylinderGeometry args={[0.08, 0.08, uprightHeight, 12]} />
        </mesh>
      ))}
    </group>
  );
}

/** Broadcast-style line painted across the field: blue at the line of scrimmage, yellow to gain. */
function FieldLine({ z, color }: { z: number; color: string }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, z]}>
      <planeGeometry args={[FIELD.widthYds, 0.2]} />
      <meshBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} />
    </mesh>
  );
}

/**
 * Regulation field: one textured plane for all markings, turf detail maps, grass
 * blades near the camera, and 3D goal posts. The line of scrimmage is always
 * z = 0, so the field slides under the players to put the ball on `ballOn`.
 */
export function Field({ ballOn, lines = false }: { ballOn: number; lines?: boolean }) {
  const gl = useThree((state) => state.gl);
  const texture = useMemo(() => createFieldTexture(), []);
  const detail = useMemo(() => createGrassDetailTexture(), []);

  useEffect(() => {
    texture.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    detail.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    detail.needsUpdate = true;
  }, [texture, detail, gl]);

  useEffect(
    () => () => {
      texture.dispose();
      detail.dispose();
    },
    [texture, detail],
  );

  return (
    <>
    {lines ? <FieldLine z={0} color="#2f6bff" /> : null}
    {lines && ballOn < 90 ? <FieldLine z={10} color="#ffd400" /> : null}
    <group position={[0, 0, -ballOn]}>
      <Grass map={texture} offsetZ={-ballOn} />
      {/* Stadium surround, so the field never floats on the background color. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, FIELD_PLANE.centerZ]}>
        <planeGeometry args={[260, 320]} />
        <meshStandardMaterial color="#15161a" roughness={1} metalness={0} />
      </mesh>

      {/* Field markings plane. rotation -PI/2 maps plane local +Y to world -Z,
          so the top of the canvas (z = FIELD_VIEW.z0) sits behind the offense. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, FIELD_PLANE.centerZ]} receiveShadow>
        <planeGeometry args={[FIELD_PLANE.widthYds, FIELD_PLANE.depthYds]} />
        <meshStandardMaterial
          map={texture}
          bumpMap={detail}
          bumpScale={1.4}
          roughnessMap={detail}
          roughness={1}
          envMapIntensity={0.25}
          metalness={0}
        />
      </mesh>

      <GoalPost z={FIELD.offenseEndZoneBackZ} color="#facc15" />
      <GoalPost z={FIELD.defenseEndZoneBackZ} color="#facc15" />
    </group>
    </>
  );
}

/** Exposed for tests or later modules that need the field plane transform. */
export const fieldPlaneRotation: [number, number, number] = [-Math.PI / 2, 0, 0];

/** Dispose helper kept next to the factory for symmetry with other scene assets. */
export function disposeFieldTexture(texture: THREE.Texture): void {
  texture.dispose();
}
