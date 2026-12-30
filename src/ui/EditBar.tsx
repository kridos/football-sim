import { usePlayStore } from '../store/playStore';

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
      className="absolute left-3 top-3 z-20 w-[280px] max-w-[calc(100%-1.5rem)] rounded-xl border border-slate-700/80 bg-slate-950/90 p-3 shadow-2xl backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Route Editor</h2>
        <button
          type="button"
          onClick={closeEditMode}
          className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white"
        >
          Done
        </button>
      </div>

      <div className="space-y-2">
        {groups.map((group) => (
          <div key={group.title}>
            <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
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
                    className={`flex items-center justify-center gap-1 rounded-md px-1 py-1 text-[10px] font-semibold ring-1 transition active:scale-95 ${
                      isActive
                        ? 'bg-emerald-400 text-slate-950 ring-emerald-300'
                        : 'bg-slate-900 text-slate-300 ring-white/10 hover:bg-slate-800 hover:text-white'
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

      <p role="status" className="mt-2 text-[10px] leading-snug text-slate-400">
        {hint}
      </p>
    </aside>
  );
}
