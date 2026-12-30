import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * Prolate football mesh: brown leather body, two white end stripes and
 * laces. Local long axis is +Z (about 0.3 yd / 11 in long), so a group can
 * aim it along its velocity with lookAt-style quaternions.
 */
export function FootballMesh() {
  const leather = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#7c3a12', roughness: 0.62, metalness: 0.02 }),
    [],
  );
  const ink = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55, metalness: 0 }), []);
  useEffect(
    () => () => {
      leather.dispose();
      ink.dispose();
    },
    [leather, ink],
  );

  return (
    <group scale={[1, 1, 1.5]}>
      <mesh material={leather} castShadow>
        <sphereGeometry args={[0.098, 20, 14]} />
      </mesh>
      {/* End stripes */}
      <mesh material={ink} position={[0, 0, 0.066]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.081, 0.011, 6, 20]} />
      </mesh>
      <mesh material={ink} position={[0, 0, -0.066]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.081, 0.011, 6, 20]} />
      </mesh>
      {/* Laces along the top */}
      {[-0.03, -0.01, 0.01, 0.03].map((z) => (
        <mesh key={z} material={ink} position={[0, 0.094, z]}>
          <boxGeometry args={[0.016, 0.012, 0.012]} />
        </mesh>
      ))}
      <mesh material={ink} position={[0, 0.098, 0]}>
        <boxGeometry args={[0.012, 0.01, 0.09]} />
      </mesh>
    </group>
  );
}
