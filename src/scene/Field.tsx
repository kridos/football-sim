import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FIELD } from '../sim/units';
import { FIELD_PLANE, createFieldTexture } from './fieldTexture';

function GoalPost({ z, color }: { z: number; color: string }) {
  const barY = FIELD.goalPostCrossbarYds;
  const uprightHeight = FIELD.goalPostHeightYds;
  const postHalf = FIELD.goalPostWidthYds / 2;
  return (
    <group position={[0, 0, z]}>
      {/* Gooseneck base */}
      <mesh position={[0, barY / 2, 0]}>
        <cylinderGeometry args={[0.09, 0.11, barY, 10]} />
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.35} />
      </mesh>
      {/* Crossbar */}
      <mesh position={[0, barY, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.085, 0.085, FIELD.goalPostWidthYds, 10]} />
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.35} />
      </mesh>
      {/* Uprights */}
      {[-postHalf, postHalf].map((x) => (
        <mesh key={x} position={[x, barY + uprightHeight / 2, 0]}>
          <cylinderGeometry args={[0.08, 0.08, uprightHeight, 10]} />
          <meshStandardMaterial color={color} roughness={0.45} metalness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

/** Regulation field: one textured plane for all markings, plus 3D goal posts. */
export function Field() {
  const gl = useThree((state) => state.gl);
  const texture = useMemo(() => createFieldTexture(), []);

  useEffect(() => {
    texture.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
  }, [texture, gl]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group>
      {/* Stadium surround, so the field never floats on the background color. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, FIELD_PLANE.centerZ]}>
        <planeGeometry args={[260, 320]} />
        <meshStandardMaterial color="#0b1f17" roughness={1} metalness={0} />
      </mesh>

      {/* Field markings plane. rotation -PI/2 maps plane local +Y to world -Z,
          so the top of the canvas (z = FIELD_VIEW.z0) sits behind the offense. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, FIELD_PLANE.centerZ]}>
        <planeGeometry args={[FIELD_PLANE.widthYds, FIELD_PLANE.depthYds]} />
        <meshStandardMaterial map={texture} roughness={0.96} metalness={0} />
      </mesh>

      <GoalPost z={FIELD.offenseEndZoneBackZ} color="#facc15" />
      <GoalPost z={FIELD.defenseEndZoneBackZ} color="#facc15" />
    </group>
  );
}

/** Exposed for tests or later modules that need the field plane transform. */
export const fieldPlaneRotation: [number, number, number] = [-Math.PI / 2, 0, 0];

/** Dispose helper kept next to the factory for symmetry with other scene assets. */
export function disposeFieldTexture(texture: THREE.Texture): void {
  texture.dispose();
}
