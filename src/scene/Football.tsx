import * as THREE from 'three';

/** Half length and radius in yards: 11 inches long, 6.7 inches across. */
const HALF = 0.153;
const RADIUS = 0.093;

const radiusAt = (z: number): number => RADIUS * Math.pow(Math.max(0, 1 - (z / HALF) ** 2), 0.72);

/** Surface of the ball between two points along its long axis (+Z), raised by `lift`. */
function shell(from: number, to: number, lift = 0, steps = 28): THREE.BufferGeometry {
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const z = from + ((to - from) * i) / steps;
    return new THREE.Vector2(radiusAt(z) + lift, z);
  });
  return new THREE.LatheGeometry(points, 28).rotateX(Math.PI / 2);
}

const BODY = shell(-HALF, HALF);
const STRIPES = [shell(0.074, 0.095, 0.0012, 4), shell(-0.095, -0.074, 0.0012, 4)];
const LACE = new THREE.CapsuleGeometry(0.0035, 0.024, 3, 6).rotateZ(Math.PI / 2);
const SEAM = new THREE.CapsuleGeometry(0.003, 0.098, 3, 6).rotateX(Math.PI / 2);
const LEATHER = new THREE.MeshStandardMaterial({ color: '#5a2a12', roughness: 0.68, envMapIntensity: 0.6 });
const WHITE = new THREE.MeshStandardMaterial({ color: '#e9e7e0', roughness: 0.7 });

/** Football with painted stripes and laces. The long axis is +Z, so a group can aim it along its flight. */
export function FootballMesh() {
  return (
    <group>
      <mesh geometry={BODY} material={LEATHER} castShadow />
      {STRIPES.map((geometry, i) => (
        <mesh key={i} geometry={geometry} material={WHITE} />
      ))}
      <mesh geometry={SEAM} material={WHITE} position={[0, RADIUS, 0]} />
      {[-0.042, -0.028, -0.014, 0, 0.014, 0.028, 0.042].map((z) => (
        <mesh key={z} geometry={LACE} material={WHITE} position={[0, radiusAt(z) + 0.002, z]} />
      ))}
    </group>
  );
}
