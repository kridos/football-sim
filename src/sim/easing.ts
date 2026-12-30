import type { EasingName } from '../types/play';
import { clamp } from './units';

/** Easing curves map normalized segment progress (0..1) to normalized arc-length (0..1). */
export const EASINGS: Record<EasingName, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - Math.pow(1 - t, 3),
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

export const EASING_NAMES: EasingName[] = ['linear', 'easeIn', 'easeOut', 'easeInOut'];

export function applyEasing(name: EasingName, t: number): number {
  const x = clamp(t, 0, 1);
  const fn = EASINGS[name] ?? EASINGS.linear;
  return clamp(fn(x), 0, 1);
}
