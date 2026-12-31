import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FIELD_PLANE, FIELD_VIEW } from './fieldTexture';

/**
 * Real grass blades around the camera.
 *
 * One patch of instanced blades follows the camera. Each blade keeps its own
 * place on the field (positions wrap around the patch), and takes its color from
 * the painted field texture, so the yard lines show up on the grass itself.
 */

const PATCH = 30;
const CLUMPS = 42000;
const BLADES_PER_CLUMP = 5;
const BLADE_HEIGHT = 0.06;
/** Blades are smaller than a pixel from higher up, so they are not drawn. */
const MAX_CAMERA_HEIGHT = 9;

function clumpGeometry(): THREE.InstancedBufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < BLADES_PER_CLUMP; i += 1) {
    const a = (i / BLADES_PER_CLUMP) * Math.PI * 2 + i;
    const r = 0.055 * (0.4 + ((i * 0.37) % 0.6));
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const w = 0.0075;
    const lean = 0.022;
    const h = BLADE_HEIGHT * (0.7 + ((i * 0.53) % 0.45));
    positions.push(
      cx - Math.sin(a) * w, 0, cz + Math.cos(a) * w,
      cx + Math.sin(a) * w, 0, cz - Math.cos(a) * w,
      cx + Math.cos(a) * lean, h, cz + Math.sin(a) * lean,
    );
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // Lit like the ground, so the patch blends into the turf around it.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const spots = new Float32Array(CLUMPS * 4);
  for (let i = 0; i < CLUMPS; i += 1) {
    spots[i * 4] = Math.random() * PATCH;
    spots[i * 4 + 1] = Math.random() * PATCH;
    spots[i * 4 + 2] = Math.random() * Math.PI * 2;
    spots[i * 4 + 3] = 0.65 + Math.random() * 0.6;
  }
  geometry.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spots, 4));
  geometry.instanceCount = CLUMPS;
  return geometry;
}

export function Grass({ map, offsetZ }: { map: THREE.Texture; offsetZ: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const uniforms = useMemo(() => ({ uCenter: { value: new THREE.Vector2() }, uField: { value: map } }), [map]);
  const geometry = useMemo(clumpGeometry, []);
  const material = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          attribute vec4 aSpot; uniform vec2 uCenter; uniform sampler2D uField; varying vec3 vGrass;`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          vec2 corner = uCenter - ${(PATCH / 2).toFixed(1)};
          vec2 spot = corner + mod(aSpot.xy - corner, ${PATCH.toFixed(1)});
          float edge = 1.0 - smoothstep(0.6, 1.0, distance(spot, uCenter) / ${(PATCH / 2).toFixed(1)});
          float cs = cos(aSpot.z); float sn = sin(aSpot.z);
          vec3 transformed = vec3(cs * position.x - sn * position.z, position.y * aSpot.w * edge, sn * position.x + cs * position.z);
          transformed.xz += spot;
          vec2 fieldUv = vec2((spot.x - ${FIELD_VIEW.x0.toFixed(1)}) / ${FIELD_PLANE.widthYds.toFixed(1)},
                              1.0 - (spot.y - ${FIELD_VIEW.z0.toFixed(1)}) / ${FIELD_PLANE.depthYds.toFixed(1)});
          // Dark at the root, bright at the tip.
          float tip = clamp(position.y / ${BLADE_HEIGHT.toFixed(3)}, 0.0, 1.0);
          vGrass = texture2D(uField, fieldUv).rgb * mix(0.8, 1.3 * (0.85 + 0.3 * fract(aSpot.z * 7.0)), tip);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrass;')
        // Both faces of a blade use the ground normal.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vGrass;');
    };
    return m;
  }, [uniforms]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const forward = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const m = mesh.current;
    if (!m) return;
    m.visible = camera.position.y < MAX_CAMERA_HEIGHT;
    if (!m.visible) return;
    // Most of the patch goes where the camera looks.
    camera.getWorldDirection(forward).setY(0).normalize();
    uniforms.uCenter.value.set(
      camera.position.x + forward.x * PATCH * 0.36,
      camera.position.z + forward.z * PATCH * 0.36 - offsetZ,
    );
  });

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} receiveShadow />;
}
