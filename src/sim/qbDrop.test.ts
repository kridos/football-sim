import { describe, expect, it } from 'vitest';
import { QB_DROP_DEPTH_YDS, QB_DROP_PRESETS, buildDropbackSegment, buildDropbackWaypoints } from './qbDrop';

describe('QB drop presets', () => {
  it('matches realistic football drop depths', () => {
    expect(QB_DROP_DEPTH_YDS['3-step']).toBe(3);
    expect(QB_DROP_DEPTH_YDS['5-step']).toBe(6);
    expect(QB_DROP_DEPTH_YDS['7-step']).toBe(9);
    expect(QB_DROP_PRESETS['5-step'].depthYds).toBe(6);
  });

  it('drops straight back toward the backfield (-Z)', () => {
    for (const preset of Object.keys(QB_DROP_DEPTH_YDS) as (keyof typeof QB_DROP_DEPTH_YDS)[]) {
      const waypoints = buildDropbackWaypoints([1, -5], preset);
      expect(waypoints).toHaveLength(1);
      expect(waypoints[0][0]).toBe(1);
      expect(waypoints[0][1]).toBe(-5 - QB_DROP_DEPTH_YDS[preset]);
    }
  });

  it('supports lateral drift and builds a valid MoveSegment', () => {
    const seg = buildDropbackSegment('qb-drop', [0, -5], {
      preset: '5-step',
      startTime: 2,
      endTime: 3.5,
      driftX: 1.5,
    });
    expect(seg.type).toBe('dropback');
    expect(seg.smooth).toBe(false);
    expect(seg.easing).toBe('easeOut');
    expect(seg.waypoints).toEqual([[1.5, -11]]);
    expect(seg.endTime - seg.startTime).toBe(1.5);
  });
});
