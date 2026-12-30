import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { computeEditedTimes, type SegmentEdge } from '../../sim/timelineOps';
import { usePlayStore } from '../../store/playStore';
import type { MoveSegment } from '../../types/play';
import { SEGMENT_COLORS } from './palette';

interface DragState {
  mode: SegmentEdge;
  pointerId: number;
  startX: number;
  zoom: number;
  origStart: number;
  origEnd: number;
}

interface SegmentBlockProps {
  playerId: string;
  segment: MoveSegment;
  pxPerSec: number;
  selected: boolean;
}

/**
 * One move segment on a player track. Drag the body to slide it in time; drag
 * the left or right edge to change its start or end time. Each pointer move
 * writes new times to the store, which builds a new PlayDocument, so the 3D
 * scene updates while you drag.
 */
export function SegmentBlock({ playerId, segment, pxPerSec, selected }: SegmentBlockProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const color = SEGMENT_COLORS[segment.type];
  const width = Math.max(2, (segment.endTime - segment.startTime) * pxPerSec);

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, mode: SegmentEdge) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    // Capture on the block itself, so moves keep coming during a resize even
    // when the pointer leaves the thin edge handle.
    blockRef.current?.setPointerCapture(event.pointerId);
    const { selectSegment, timelineZoom } = usePlayStore.getState();
    selectSegment({ playerId, segmentId: segment.id });
    dragRef.current = {
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      zoom: timelineZoom,
      origStart: segment.startTime,
      origEnd: segment.endTime,
    };
  };

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { play, snapEnabled, updateSegmentTimes } = usePlayStore.getState();
    const deltaSeconds = (event.clientX - drag.startX) / drag.zoom;
    const next = computeEditedTimes(
      drag.origStart,
      drag.origEnd,
      drag.mode,
      deltaSeconds,
      play.duration,
      snapEnabled,
    );
    updateSegmentTimes(playerId, segment.id, next);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const block = blockRef.current;
    if (block?.hasPointerCapture(event.pointerId)) block.releasePointerCapture(event.pointerId);
  };

  return (
    <div
      ref={blockRef}
      title={`${segment.type} · ${segment.startTime.toFixed(2)}s → ${segment.endTime.toFixed(2)}s`}
      onPointerDown={(event) => beginDrag(event, 'move')}
      onPointerMove={onMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={`group absolute top-[3px] bottom-[3px] flex cursor-grab touch-none select-none items-center overflow-hidden rounded-md border text-[10px] font-semibold uppercase tracking-wide text-slate-100 shadow-sm hover:z-10 hover:brightness-125 active:cursor-grabbing ${
        selected ? 'z-10 ring-2 ring-white/80' : ''
      }`}
      style={{
        left: segment.startTime * pxPerSec,
        width,
        backgroundColor: `${color}2e`,
        borderColor: `${color}99`,
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: color }}
      />
      <span className="pointer-events-none truncate pl-2 pr-2.5">{segment.type}</span>
      <span
        aria-hidden="true"
        title="Drag to change the start time"
        onPointerDown={(event) => beginDrag(event, 'resize-start')}
        className="absolute inset-y-0 left-0 w-[6px] cursor-ew-resize hover:bg-white/30"
      />
      <span
        aria-hidden="true"
        title="Drag to change the end time"
        onPointerDown={(event) => beginDrag(event, 'resize-end')}
        className="absolute inset-y-0 right-0 w-[6px] cursor-ew-resize hover:bg-white/30"
      />
    </div>
  );
}
