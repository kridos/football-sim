import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** Broadcast-camera finish: slight contrast, darker corners and fine sensor grain. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      vec2 d = vUv - 0.5;
      c *= 1.0 - dot(d, d) * 0.55;
      c += (hash(vUv * 1000.0) - 0.5) * 0.018;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Bloom on the floodlights, filmic tone mapping, then the grade. Takes over rendering from R3F. */
export function Effects() {
  const { gl, scene, camera, size, viewport } = useThree();

  const { composer, bloom, grade } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(gl, target);
    composer.addPass(new RenderPass(scene, camera));
    // Threshold above 1: only light sources glow, never white paint or jerseys.
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.5, 1.6);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    return { composer, bloom, grade };
  }, [gl, scene, camera]);

  useEffect(() => {
    composer.setPixelRatio(viewport.dpr);
    composer.setSize(size.width, size.height);
    // The glow is blurry anyway: a third of the size looks the same and costs a fraction.
    bloom.setSize((size.width * viewport.dpr) / 3, (size.height * viewport.dpr) / 3);
  }, [composer, bloom, size, viewport.dpr]);

  useEffect(
    () => () => {
      composer.passes.forEach((pass) => pass.dispose());
      composer.dispose();
    },
    [composer],
  );

  useFrame(({ clock }, delta) => {
    grade.uniforms.time.value = clock.elapsedTime % 10;
    composer.render(delta);
  }, 1);

  return null;
}
