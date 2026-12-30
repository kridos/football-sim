import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Field } from './Field';
import { Players } from './Players';
import { RouteEditor } from './RouteEditor';

/**
 * The Studio 3D scene. The playhead is advanced by the playback loop in
 * App.tsx (not here), so the timeline keeps running on the Playbook screen too.
 */
export function SceneLights() {
  return (
    <>
      <hemisphereLight args={['#dbeafe', '#1f3b2a', 1.2]} />
      <directionalLight position={[35, 70, -25]} intensity={2.6} color="#fff7e6" />
      <directionalLight position={[-40, 45, 90]} intensity={0.7} color="#bcd7ff" />
    </>
  );
}

export function Scene() {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ fov: 45, near: 0.1, far: 800, position: [0, 38, -33] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#0a1424']} />
      <SceneLights />
      <Field />
      <Players />
      <RouteEditor />
      <OrbitControls
        makeDefault
        target={[0, 0, 9]}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.47}
        minDistance={8}
        maxDistance={190}
      />
    </Canvas>
  );
}
