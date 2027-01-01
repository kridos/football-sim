import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { playbackClock } from '../store/playbackClock';
import { usePlayStore } from '../store/playStore';
import { ballOnYard } from '../types/play';
import { Effects } from './Effects';
import { Field } from './Field';
import { Players } from './Players';
import { RouteEditor } from './RouteEditor';
import { RoutePreview } from './RoutePreview';
import { Stadium } from './Stadium';
import { StudioBall } from './StudioBall';

/**
 * The Studio 3D scene. The playhead is advanced by the playback loop in
 * App.tsx (not here), so the timeline keeps running on the Playbook screen too.
 */

/**
 * Night game under floodlights. The key light casts shadows, focused on the area
 * around the play so they stay sharp. The other corners fill in without shadows.
 */
export function SceneLights() {
  const key = useRef<THREE.DirectionalLight>(null);
  const target = useRef<THREE.Object3D>(null);

  useEffect(() => {
    if (key.current && target.current) key.current.target = target.current;
  }, []);

  return (
    <>
      <hemisphereLight args={['#aebfe6', '#25331f', 0.55]} />
      <object3D ref={target} position={[0, 0, 14]} />
      <directionalLight
        ref={key}
        position={[48, 62, -26]}
        intensity={3.1}
        color="#fff6e6"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-camera-near={10}
        shadow-camera-far={170}
        shadow-bias={-0.0003}
        shadow-normalBias={0.025}
      />
      <directionalLight position={[-50, 45, -30]} intensity={0.95} color="#e6eeff" />
      <directionalLight position={[-45, 45, 80]} intensity={1.1} color="#e6eeff" />
      <directionalLight position={[45, 45, 85]} intensity={0.75} color="#fff3df" />
    </>
  );
}

/** What shiny things reflect: four banks of floodlights over a dark bowl and green turf. */
function createStadiumEnvironment(): THREE.Scene {
  const scene = new THREE.Scene();
  const add = (geometry: THREE.BufferGeometry, color: THREE.Color, side: THREE.Side, at: [number, number, number]) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side }));
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  add(new THREE.SphereGeometry(50, 24, 16), new THREE.Color('#1a2338'), THREE.BackSide, [0, 0, 0.001]);
  add(new THREE.CircleGeometry(48, 32), new THREE.Color('#24401f'), THREE.DoubleSide, [0, -6, 0]);
  for (const [x, z] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) {
    add(new THREE.PlaneGeometry(16, 6), new THREE.Color('#fff8ea').multiplyScalar(22), THREE.DoubleSide, [x, 20, z]);
  }
  return scene;
}

/** Renderer settings shared by both canvases: filmic tone mapping, soft shadows, reflections. */
export function GraphicsSetup() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = createStadiumEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.02);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.55;

    return () => {
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
      envScene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        (mesh.material as THREE.Material | undefined)?.dispose();
      });
    };
  }, [gl, scene]);

  return null;
}

const SKY = '#0a1122';

/** Kept between screens, so a slow machine does not start over at full quality each time. */
let knownQuality = 2;

/** Everything around the players, shared by the Studio and Game canvases. */
export function World({ ballOn, lines }: { ballOn: number; lines?: boolean }) {
  // Slower machines render fewer pixels first, then drop the post effects.
  const [quality, setQuality] = useState(knownQuality);
  const setDpr = useThree((state) => state.setDpr);
  useEffect(() => {
    knownQuality = quality;
    if (quality < 2) setDpr(1);
  }, [quality, setDpr]);
  // Building the stadium causes a hitch, which says nothing about the machine.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), 2000);
    return () => clearTimeout(id);
  }, []);
  return (
    <>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={['#0e1528', 120, 620]} />
      <GraphicsSetup />
      <SceneLights />
      <group position={[0, 0, -ballOn]}>
        <Stadium />
      </group>
      <Field ballOn={ballOn} lines={lines} />
      {settled ? (
        <PerformanceMonitor iterations={5} bounds={() => [40, 60]} onDecline={() => setQuality((q) => Math.max(0, q - 1))} />
      ) : null}
      {quality > 0 ? <Effects /> : null}
    </>
  );
}

export function Scene() {
  const play = usePlayStore((state) => state.play);
  const showRoutes = usePlayStore((state) => state.showRoutes);
  return (
    <Canvas
      dpr={[1, 1.5]}
      shadows
      camera={{ fov: 45, near: 0.1, far: 800, position: [0, 21, -25] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <World ballOn={ballOnYard(play)} lines />
      <Players />
      <StudioBall />
      {showRoutes ? <RoutePreview play={play} getTime={playbackClock.getTime} /> : null}
      <RouteEditor />
      <OrbitControls
        makeDefault
        target={[0, 0, 9]}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.49}
        minDistance={3}
        maxDistance={190}
      />
    </Canvas>
  );
}
