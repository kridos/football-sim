import { useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { isEligibleReceiver, playReads, readColor } from '../data/reads';
import { getCompiledPlay } from '../sim/evaluate';
import type { PlayDocument } from '../types/play';
import { getLabelTexture, labelAspect } from './textures';

/**
 * Every player's route as a dashed line on the turf. Bright before the snap,
 * faint once the play is running so the players stay easy to see. Receivers in
 * the read order get the color and number of their read.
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
  /** Place in the read order, or -1. */
  read: number;
}

interface RoutePreviewProps {
  play: PlayDocument;
  /** Play time in seconds, read every frame. */
  getTime: () => number;
  /** Play mode: leave out blockers, and the defense so the coverage stays a surprise. */
  receiversOnly?: boolean;
}

export function RoutePreview({ play, getTime, receiversOnly = false }: RoutePreviewProps) {
  const group = useRef<THREE.Group>(null);

  const routes = useMemo(() => {
    const out: Route[] = [];
    const reads = playReads(play);
    for (const player of getCompiledPlay(play).players) {
      if (receiversOnly && (player.track.side === 'defense' || !isEligibleReceiver(player.track.id))) continue;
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
        color: readColor(reads, player.track.id) ?? (player.track.side === 'offense' ? OFFENSE_LINE : DEFENSE_LINE),
        read: reads.indexOf(player.track.id),
        points,
        tip,
        yaw: last.endYaw,
      });
    }
    return out;
  }, [play, receiversOnly]);

  useFrame(() => {
    const root = group.current;
    if (!root) return;
    // Fades over the first half second after the snap.
    const k = THREE.MathUtils.clamp((getTime() - play.snapTime) / 0.5, 0, 1);
    const opacity = THREE.MathUtils.lerp(PRE_SNAP_OPACITY, LIVE_OPACITY, k);
    root.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.Material | undefined;
      if (material) material.opacity = opacity;
    });
  });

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
          {route.read >= 0 ? (
            <sprite position={[route.tip.x, 1.1, route.tip.z]} scale={[1.3 * labelAspect('1'), 1.3, 1]}>
              <spriteMaterial map={getLabelTexture(String(route.read + 1), route.color)} transparent depthWrite={false} />
            </sprite>
          ) : null}
        </group>
      ))}
    </group>
  );
}
