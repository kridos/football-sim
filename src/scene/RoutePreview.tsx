import { useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCompiledPlay } from '../sim/evaluate';
import { playbackClock } from '../store/playbackClock';
import { usePlayStore } from '../store/playStore';

/**
 * Every player's route as a dashed line on the turf. Bright before the snap,
 * faint once the play is running so the players stay easy to see.
 */

const OFFENSE_LINE = '#ffffff';
const DEFENSE_LINE = '#ffc72c';
const Y = 0.05;
const PRE_SNAP_OPACITY = 0.95;
const LIVE_OPACITY = 0.22;

interface Route {
  id: string;
  color: string;
  points: THREE.Vector3[];
  /** Flat arrowhead at the end of the route. */
  tip: THREE.Vector3;
  yaw: number;
}

export function RoutePreview() {
  const play = usePlayStore((state) => state.play);
  const show = usePlayStore((state) => state.showRoutes);
  const group = useRef<THREE.Group>(null);

  const routes = useMemo(() => {
    const out: Route[] = [];
    for (const player of getCompiledPlay(play).players) {
      const points: THREE.Vector3[] = [];
      for (const segment of player.segments) {
        if (!segment.curve) continue;
        const steps = Math.max(2, Math.ceil(segment.lengthYds));
        for (let i = points.length ? 1 : 0; i <= steps; i += 1) {
          points.push(segment.curve.getPointAt(i / steps).setY(Y));
        }
      }
      if (points.length < 2) continue;
      const tip = points[points.length - 1];
      const last = player.segments[player.segments.length - 1];
      out.push({
        id: player.track.id,
        color: player.track.side === 'offense' ? OFFENSE_LINE : DEFENSE_LINE,
        points,
        tip,
        yaw: last.endYaw,
      });
    }
    return out;
  }, [play]);

  useFrame(() => {
    const root = group.current;
    if (!root) return;
    const { snapTime } = usePlayStore.getState().play;
    // Fades over the first half second after the snap.
    const k = THREE.MathUtils.clamp((playbackClock.getTime() - snapTime) / 0.5, 0, 1);
    const opacity = THREE.MathUtils.lerp(PRE_SNAP_OPACITY, LIVE_OPACITY, k);
    root.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.Material | undefined;
      if (material) material.opacity = opacity;
    });
  });

  if (!show) return null;
  return (
    <group ref={group}>
      {routes.map((route) => (
        <group key={route.id}>
          <Line
            points={route.points}
            color={route.color}
            worldUnits
            lineWidth={0.13}
            dashed
            dashSize={0.7}
            gapSize={0.45}
            transparent
            depthWrite={false}
          />
          <mesh position={route.tip} rotation={[-Math.PI / 2, 0, route.yaw - Math.PI / 2]}>
            <circleGeometry args={[0.45, 3]} />
            <meshBasicMaterial color={route.color} transparent depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
