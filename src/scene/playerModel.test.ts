import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildSkeleton } from './playerModel';

describe('Blender player skeleton', () => {
  it('stands straight with arms down at zero rotation, feet near the turf', () => {
    const names = ['pelvis', 'torso', 'chest', 'head', 'legPos', 'kneePos', 'anklePos', 'armPos', 'elbowPos', 'handPos', 'legNeg', 'armNeg'];
    const { root, skeleton } = buildSkeleton(names);
    root.updateMatrixWorld(true);
    const at = (name: string) => skeleton.bones[names.indexOf(name)].getWorldPosition(new THREE.Vector3());
    expect(skeleton.bones.every(Boolean)).toBe(true);
    expect(at('handPos').x).toBeCloseTo(at('armPos').x, 6);
    expect(at('handPos').y).toBeLessThan(at('elbowPos').y);
    expect(at('anklePos').x).toBeCloseTo(at('legPos').x, 6);
    expect(at('anklePos').y).toBeGreaterThan(0.08);
    expect(at('anklePos').y).toBeLessThan(0.2);
    expect(at('armNeg').x).toBeCloseTo(-at('armPos').x, 6);
  });
});
