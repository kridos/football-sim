import { useEffect, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Field } from './Field';
import { Players } from './Players';
import { RouteEditor } from './RouteEditor';
import { Stadium } from './Stadium';

/**
 * The Studio 3D scene. The playhead is advanced by the playback loop in
 * App.tsx (not here), so the timeline keeps running on the Playbook screen too.
 */

/** Late-afternoon sun with shadows that cover the whole field, plus a cool fill light. */
export function SceneLights() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const target = useRef<THREE.Object3D>(null);

  useEffect(() => {
    if (sun.current && target.current) sun.current.target = target.current;
  }, []);

  return (
    <>
      <hemisphereLight args={['#cfe3ff', '#2d4a33', 0.85]} />
      <object3D ref={target} position={[0, 0, 50]} />
      <directionalLight
        ref={sun}
        position={[55, 85, -5]}
        intensity={3.0}
        color="#fff3dc"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-64}
        shadow-camera-right={64}
        shadow-camera-top={92}
        shadow-camera-bottom={-92}
        shadow-camera-near={10}
        shadow-camera-far={280}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <directionalLight position={[-40, 45, 90]} intensity={0.55} color="#bcd7ff" />
    </>
  );
}

/**
 * Renderer-level realism: filmic tone mapping, soft shadow maps, and a
 * procedural environment map (from Three's built-in RoomEnvironment) so
 * helmets, pads, and the ball pick up soft reflections.
 */
export function GraphicsSetup() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.08;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.35;

    return () => {
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
      envScene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
      });
    };
  }, [gl, scene]);

  return null;
}

/** Sky, fog and background shared by the Studio and Game canvases. */
export const SCENE_FOG = { color: '#c4d8ea', near: 150, far: 520 } as const;

export function Scene() {
  return (
    <Canvas
      dpr={[1, 2]}
      shadows
      camera={{ fov: 45, near: 0.1, far: 800, position: [0, 38, -33] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#9dbede']} />
      <fog attach="fog" args={[SCENE_FOG.color, SCENE_FOG.near, SCENE_FOG.far]} />
      <GraphicsSetup />
      <SceneLights />
      <Stadium />
      <Field />
      <Players />
      <RouteEditor />
      <OrbitControls
        makeDefault
        target={[0, 0, 9]}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.49}
        minDistance={8}
        maxDistance={190}
      />
    </Canvas>
  );
}
