import { useEffect } from 'react';
import { playReads } from '../data/reads';
import { ownSide } from '../types/play';
import { usePlayStore, usePlaybackTime } from '../store/playStore';
import { addPoint, movePlayer } from '../sim/routeEdit';
import { PlaybookPanel } from '../ui/PlaybookPanel';
import { PlayDiagramSvg } from './PlayDiagramSvg';

/**
 * The "Playbook" screen: a top-down dot diagram of the current play on the
 * right (click a player, then drag his route or pick a ready-made one)
 * and the playbook list on the left. The timeline drawer stays at the bottom,
 * and live markers on the diagram follow the playhead.
 */
export function PlaybookScreen() {
  const play = usePlayStore((state) => state.play);
  const editingPlayerId = usePlayStore((state) => state.editingPlayerId);
  const selectedSegment = usePlayStore((state) => state.selectedSegment);
  const setEditingPlayer = usePlayStore((state) => state.setEditingPlayer);
  const selectSegment = usePlayStore((state) => state.selectSegment);
  const selectedPoint = usePlayStore((state) => state.selectedPoint);
  const selectPoint = usePlayStore((state) => state.selectPoint);
  const movePoint = usePlayStore((state) => state.movePoint);
  const editPlay = usePlayStore((state) => state.editPlay);
  const remember = usePlayStore((state) => state.remember);
  const time = usePlaybackTime();

  // A playbook page is about one team, so the other one is not on it.
  const side = ownSide(play);
  const tracks = play[side];
  // Somebody with a route to change: the first read, or anybody on a defense or a kick.
  const first = side === 'offense' ? playReads(play)[0] : undefined;
  const fallbackId = (tracks.find((t) => t.id === first) ?? tracks[0])?.id ?? null;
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
            selectedPoint={selectedPoint}
            onSelectPoint={selectPoint}
            onMovePoint={movePoint}
            onAddPoint={(id, point, at) => {
              editPlay((current) => addPoint(current, id, point, at));
              selectPoint(id, point);
            }}
            onMovePlayer={(id, at) => editPlay((current) => movePlayer(current, id, at))}
            onEditStart={remember}
            liveTime={time}
            title={`Play diagram: ${play.name}`}
            className="h-full w-full"
          />
        </div>
      </div>
    </div>
  );
}
