import { useEffect, useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getCompiledPlay } from '../sim/evaluate';
import { usePlayStore } from '../store/playStore';
import type { PlayerTrack, Vec2 } from '../types/play';
import { SEGMENT_COLORS } from '../ui/timeline/palette';

/**
 * On-field route editor.
 *
 * In edit mode the selected player's route is drawn with the same compiled
 * curves the evaluator uses, and every waypoint gets a draggable handle.
 * Dragging projects the pointer onto the turf plane (y = 0) and writes the new
 * waypoint to the store, which builds a new PlayDocument. OrbitControls are
 * paused while a handle is dragged. Nothing here re-renders per frame: screen
 * writes happen only when the document changes.
 */

const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const LINE_Y = 0.06;
const HANDLE_Y = 0.14;
const HANDLE_RADIUS = 0.68;

interface DragState {
  pointerId: number;
  playerId: string;
  segmentId: string;
  waypointIndex: number;
}

/** Gate component: hooks live in RouteEditHandles, mounted only while editing. */
export function RouteEditor() {
  const editMode = usePlayStore((state) => state.editMode);
  const editingPlayerId = usePlayStore((state) => state.editingPlayerId);
  if (!editMode || !editingPlayerId) return null;
  return <RouteEditHandles key={editingPlayerId} playerId={editingPlayerId} />;
}

function RouteEditHandles({ playerId }: { playerId: string }) {
  const play = usePlayStore((state) => state.play);
  const selectedSegment = usePlayStore((state) => state.selectedSegment);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as { enabled: boolean } | null;

  const dragRef = useRef<DragState | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  const track: PlayerTrack | undefined = useMemo(
    () => [...play.offense, ...play.defense].find((t) => t.id === playerId),
    [play, playerId],
  );

  const compiled = useMemo(
    () => getCompiledPlay(play).players.find((p) => p.track.id === playerId),
    [play, playerId],
  );

  const lines = useMemo(() => {
    if (!compiled) return [];
    const steps = 32;
    return compiled.segments
      .map((segment) => {
        const points: [number, number, number][] = [];
        if (segment.curve) {
          for (let i = 0; i <= steps; i += 1) {
            const p = segment.curve.getPointAt(i / steps);
            points.push([p.x, LINE_Y, p.z]);
          }
        }
        return { id: segment.id, type: segment.type, points };
      })
      .filter((line) => line.points.length > 1);
  }, [compiled]);

  // Release the window listeners and OrbitControls if the editor closes mid-drag.
  useEffect(() => () => cleanupRef.current?.(), []);

  const beginDrag = (event: ThreeEvent<PointerEvent>, segmentId: string, waypointIndex: number) => {
    if (event.button !== 0 || dragRef.current) return;
    event.stopPropagation();

    const dom = gl.domElement;
    const pointerId = event.pointerId;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();

    usePlayStore.getState().selectSegment({ playerId, segmentId });
    dragRef.current = { pointerId, playerId, segmentId, waypointIndex };

    if (controls) controls.enabled = false;
    dom.style.cursor = 'grabbing';

    function cleanup() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (controls) controls.enabled = true;
      dom.style.cursor = '';
      cleanupRef.current = null;
    }

    function onMove(e: PointerEvent) {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const rect = dom.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(GROUND, hit)) return;
      const point: Vec2 = [hit.x, hit.z];
      usePlayStore.getState().updateWaypoint(drag.playerId, drag.segmentId, drag.waypointIndex, point);
    }

    function onEnd(e: PointerEvent) {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
      cleanup();
    }

    cleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  if (!track) return null;

  return (
    <group>
      {lines.map((line) => (
        <Line
          key={line.id}
          points={line.points}
          color={SEGMENT_COLORS[line.type]}
          lineWidth={2.5}
          transparent
          opacity={0.9}
          depthTest={false}
          renderOrder={5}
        />
      ))}
      {track.segments.map((segment) =>
        segment.waypoints.map((wp, index) => {
          const selected =
            selectedSegment?.playerId === playerId && selectedSegment.segmentId === segment.id;
          const color = SEGMENT_COLORS[segment.type];
          const label = `${track.label} ${segment.type} waypoint ${index + 1}`;
          return (
            <group key={`${segment.id}:${index}`} position={[wp[0], HANDLE_Y, wp[1]]}>
              {selected ? (
                <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={11}>
                  <ringGeometry args={[HANDLE_RADIUS + 0.22, HANDLE_RADIUS + 0.44, 32]} />
                  <meshBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.95} />
                </mesh>
              ) : null}
              <mesh
                name={label}
                renderOrder={12}
                scale={selected ? 1.12 : 1}
                onPointerDown={(event) => beginDrag(event, segment.id, index)}
                onPointerOver={() => {
                  if (!dragRef.current) domCursor(gl.domElement, 'grab');
                }}
                onPointerOut={() => {
                  if (!dragRef.current) domCursor(gl.domElement, '');
                }}
              >
                <sphereGeometry args={[HANDLE_RADIUS, 22, 16]} />
                <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.95} />
              </mesh>
              <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={13}>
                <circleGeometry args={[0.24, 18]} />
                <meshBasicMaterial color="#0f172a" depthTest={false} transparent opacity={0.85} />
              </mesh>
            </group>
          );
        }),
      )}
    </group>
  );
}

function domCursor(dom: HTMLElement, cursor: string): void {
  dom.style.cursor = cursor;
}
