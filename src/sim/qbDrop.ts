import type { EasingName, MoveSegment, Vec2 } from '../types/play';

/** Realistic QB drop depths measured from the shotgun / under-center start point toward -Z. */
export const QB_DROP_PRESETS = {
  '3-step': { label: '3-step drop', steps: 3, depthYds: 3 },
  '5-step': { label: '5-step drop', steps: 5, depthYds: 6 },
  '7-step': { label: '7-step drop', steps: 7, depthYds: 9 },
} as const;

export type QbDropPreset = keyof typeof QB_DROP_PRESETS;

export const QB_DROP_DEPTH_YDS: Record<QbDropPreset, number> = {
  '3-step': 3,
  '5-step': 6,
  '7-step': 9,
};

export interface DropbackOptions {
  preset: QbDropPreset;
  startTime: number;
  endTime: number;
  /** Lateral drift in yards; + shifts toward +X. */
  driftX?: number;
  easing?: EasingName;
}

/** Waypoints for a straight dropback of the preset depth toward the backfield (-Z). */
export function buildDropbackWaypoints(startPos: Vec2, preset: QbDropPreset, driftX = 0): Vec2[] {
  return [[startPos[0] + driftX, startPos[1] - QB_DROP_DEPTH_YDS[preset]]];
}

export function buildDropbackSegment(id: string, startPos: Vec2, options: DropbackOptions): MoveSegment {
  return {
    id,
    type: 'dropback',
    startTime: options.startTime,
    endTime: options.endTime,
    easing: options.easing ?? 'easeOut',
    waypoints: buildDropbackWaypoints(startPos, options.preset, options.driftX ?? 0),
    smooth: false,
  };
}
