import { usePlayStore } from '../store/playStore';
import { ReadsEditor } from './ReadsEditor';

/**
 * Route editor panel. Pick a player, then drag the rings on the field to move
 * that player's waypoints. Picking a block on the timeline highlights one
 * segment and selects its player here.
 */
export function EditBar() {
  const play = usePlayStore((state) => state.play);
  const editingPlayerId = usePlayStore((state) => state.editingPlayerId);
  const selectedSegment = usePlayStore((state) => state.selectedSegment);
  const setEditingPlayer = usePlayStore((state) => state.setEditingPlayer);
  const closeEditMode = usePlayStore((state) => state.closeEditMode);

  const selectedTrack = [...play.offense, ...play.defense].find((t) => t.id === editingPlayerId) ?? null;
  const selectedSeg =
    selectedSegment && selectedTrack?.id === selectedSegment.playerId
      ? selectedTrack.segments.find((s) => s.id === selectedSegment.segmentId) ?? null
      : null;

  const groups = [
    { title: 'Offense', tracks: play.offense },
    { title: 'Defense', tracks: play.defense },
  ];

  let hint = 'Pick a player. Then drag the rings on the field to move waypoints.';
  if (selectedTrack && selectedSeg) {
    hint = `${selectedTrack.label} · ${selectedSeg.type} selected (${selectedSeg.startTime.toFixed(2)}s → ${selectedSeg.endTime.toFixed(2)}s). Drag a ring to move a waypoint.`;
  } else if (selectedTrack) {
    hint = `${selectedTrack.label} route. Drag a ring to move a waypoint. Pick a timeline block to highlight one segment.`;
  }

  return (
    <aside
      aria-label="Route editor"
      className="tl-scroll absolute left-3 top-3 z-20 max-h-[calc(100%-1.5rem)] w-[280px] overflow-y-auto max-w-[calc(100%-1.5rem)] rounded-xl border border-plum-700/80 bg-plum-950/90 p-3 shadow-2xl backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-white">Edit routes</h2>
        <button
          type="button"
          onClick={closeEditMode}
          className="rounded-md bg-plum-900 px-2 py-0.5 text-xs font-semibold text-plum-300 ring-1 ring-white/10 transition hover:bg-plum-800 hover:text-white"
        >
          Done
        </button>
      </div>

      <div className="space-y-2">
        {groups.map((group) => (
          <div key={group.title}>
            <div className="mb-1 text-xs font-bold text-plum-500">
              {group.title}
            </div>
            <div className="grid grid-cols-6 gap-1">
              {group.tracks.map((track) => {
                const isActive = editingPlayerId === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => setEditingPlayer(track.id)}
                    aria-pressed={isActive}
                    title={`Edit ${track.label} route`}
                    className={`flex items-center justify-center gap-1 rounded-md px-1 py-1 text-xs font-semibold ring-1 transition active:scale-95 ${
                      isActive
                        ? 'bg-gold-400 text-plum-950 ring-gold-300'
                        : 'bg-plum-900 text-plum-300 ring-white/10 hover:bg-plum-800 hover:text-white'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: track.color }}
                    />
                    {track.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <ReadsEditor />

      <p role="status" className="mt-2 text-xs leading-snug text-plum-400">
        {hint}
      </p>
    </aside>
  );
}
