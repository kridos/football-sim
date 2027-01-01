import { useEffect } from 'react';
import { ownSide } from '../types/play';
import { usePlayStore, usePlaybackTime } from '../store/playStore';
import { PlaybookPanel } from '../ui/PlaybookPanel';
import { PlayDiagramSvg } from './PlayDiagramSvg';

/**
 * The "Playbook" screen: a top-down dot diagram of the current play on the
 * right (click a player, click a segment, drag the rings to move waypoints)
 * and the playbook list on the left. The timeline drawer stays at the bottom,
 * and live markers on the diagram follow the playhead.
 */
export function PlaybookScreen() {
  const play = usePlayStore((state) => state.play);
  const editingPlayerId = usePlayStore((state) => state.editingPlayerId);
  const selectedSegment = usePlayStore((state) => state.selectedSegment);
  const setEditingPlayer = usePlayStore((state) => state.setEditingPlayer);
  const selectSegment = usePlayStore((state) => state.selectSegment);
  const updateWaypoint = usePlayStore((state) => state.updateWaypoint);
  const time = usePlaybackTime();

  // A playbook page is about one team, so the other one is not on it.
  const side = ownSide(play);
  const tracks = play[side];
  const fallbackId = tracks.find((t) => t.id === 'qb')?.id ?? tracks[0]?.id ?? null;
  const selectedPlayerId =
    editingPlayerId && tracks.some((t) => t.id === editingPlayerId) ? editingPlayerId : fallbackId;

  // Always have a player selected so its waypoint rings are visible right away.
  useEffect(() => {
    if (selectedPlayerId && selectedPlayerId !== editingPlayerId) setEditingPlayer(selectedPlayerId);
  }, [selectedPlayerId, editingPlayerId, setEditingPlayer]);

  return (
    <div className="flex h-full min-h-0 bg-plum-950">
      <PlaybookPanel />

      <div className="relative flex min-w-0 flex-1 flex-col p-3">
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <PlayDiagramSvg
            play={play}
            side={side}
            interactive
            selectedPlayerId={selectedPlayerId}
            selectedSegment={selectedSegment}
            onSelectPlayer={setEditingPlayer}
            onSelectSegment={(playerId, segmentId) => selectSegment({ playerId, segmentId })}
            onMoveWaypoint={updateWaypoint}
            liveTime={time}
            title={`Play diagram: ${play.name}`}
            className="h-full w-full"
          />
        </div>
        <div className="pointer-events-none mt-2 text-center text-[13px] text-plum-400">
          Click a player to select them, then drag a ring to change the route.
        </div>
      </div>
    </div>
  );
}
