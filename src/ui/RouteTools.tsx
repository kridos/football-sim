import { manAssignments } from '../data/manCoverages';
import {
  addPoint,
  applyReadyRoute,
  canCurve,
  canMovePlayer,
  extendRoute,
  readyRoutes,
  removePoint,
  routePoints,
  setCurve,
  type ReadyRoute,
} from '../sim/routeEdit';
import { usePlayStore } from '../store/playStore';
import type { PlayDocument } from '../types/play';
import { Choice } from './controls';

const TOOL =
  'flex h-9 items-center gap-1.5 rounded-md bg-plum-800 px-3 text-[13px] font-semibold text-plum-50 transition-colors hover:bg-plum-700 disabled:cursor-not-allowed disabled:text-plum-500 disabled:hover:bg-plum-800';

/** The shape of a route, drawn from its own steps, with the sideline on the right. */
function RouteIcon({ route }: { route: ReadyRoute }) {
  const all = [[0, 0], ...route.steps.map(([x, z]) => [x, z])];
  const xs = all.map((p) => p[0]);
  const zs = all.map((p) => p[1]);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 1);
  const at = ([x, z]: number[]) =>
    [10 + ((x - (Math.max(...xs) + Math.min(...xs)) / 2) * 15) / size, 10 - ((z - (Math.max(...zs) + Math.min(...zs)) / 2) * 15) / size] as const;
  const [sx, sy] = at(all[0]);
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" aria-hidden="true">
      <polyline points={all.map((p) => at(p).join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={sx} cy={sy} r={2} fill="currentColor" />
    </svg>
  );
}

/** Change the selected player's route: pick a ready-made one, or add, bend and remove its points. */
export function RouteTools() {
  const play = usePlayStore((state) => state.play);
  const id = usePlayStore((state) => state.editingPlayerId);
  const picked = usePlayStore((state) => state.selectedPoint);
  const screen = usePlayStore((state) => state.screen);
  const canUndo = usePlayStore((state) => state.past.length > 0);
  const { editPlay, remember, selectPoint, undo } = usePlayStore.getState();

  const track = [...play.offense, ...play.defense].find((t) => t.id === id);
  if (!track) return null;
  const points = routePoints(track);
  const ready = readyRoutes(play, track.id);
  const man = manAssignments(play).get(track.id)?.covers;
  const point = picked === null ? undefined : points[picked];

  const change = (edit: (current: PlayDocument) => PlayDocument, select: number | null = null) => {
    remember();
    editPlay(edit);
    selectPoint(track.id, select);
  };
  const extend = () => {
    change((current) => extendRoute(current, track.id));
    const after = [...usePlayStore.getState().play.offense, ...usePlayStore.getState().play.defense].find((t) => t.id === track.id)!;
    selectPoint(track.id, routePoints(after).length - 1);
  };
  /** The longest stretch has the most room for a new point. */
  const addInside = () => {
    const from = (k: number) => points[k - 1]?.at ?? track.startPos;
    const length = (k: number) => Math.hypot(points[k].at[0] - from(k)[0], points[k].at[1] - from(k)[1]);
    const k = points.reduce((best, _, i) => (length(i) > length(best) ? i : best), 0);
    const [a, b] = [from(k), points[k].at];
    change((current) => addPoint(current, track.id, k, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), k);
  };

  let hint = `Drag a point to move it.${screen === 'playbook' ? ' Drag a plus to add a break.' : ''} Squares are breaks and circles are curves.`;
  if (screen !== 'playbook') hint = 'Drag a ring on the field to move that point.';
  if (man) hint = `${track.label} follows his man, so his path comes from that route.`;
  else if (point && !canCurve(points, picked!)) hint = points[picked! + 1] ? 'This is where he stops before the snap, so it cannot be a curve.' : 'This is the end of the route. Add to the end to keep going, and then you can curve it.';
  else if (screen === 'playbook' && !point && canMovePlayer(play, track.id)) hint += ` Drag ${track.label} to line up somewhere else.`;

  return (
    <section aria-label={`Route for ${track.label}`} className="rounded-lg bg-plum-900 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-bold leading-none text-white">{track.label}</h2>
        <button type="button" className={`${TOOL} ml-auto`} onClick={undo} disabled={!canUndo}>
          Undo
        </button>
        <span className="basis-full" />
        {man ? null : (
          <>
            <button type="button" className={TOOL} onClick={extend}>
              Add to the end
            </button>
            <button type="button" className={TOOL} onClick={addInside} disabled={points.length === 0}>
              Add a break
            </button>
            {point ? (
              <>
                <Choice
                  label="Shape of this point"
                  value={point.curve ? 'curve' : 'break'}
                  disabled={!canCurve(points, picked!)}
                  onChange={(shape) => change((current) => setCurve(current, track.id, picked!, shape === 'curve'), picked)}
                  options={[['break', 'Sharp break'], ['curve', 'Curve']]}
                />
                <button type="button" className={TOOL} onClick={() => change((current) => removePoint(current, track.id, picked!))}>
                  Remove point
                </button>
              </>
            ) : null}
          </>
        )}
      </div>
      {ready.length ? (
        <div role="group" aria-label={track.side === 'offense' ? 'Ready-made routes' : 'Ready-made jobs'} className="-mx-1 mt-2 grid grid-cols-3">
          {ready.map((route) => (
            <button
              key={route.id}
              type="button"
              title={route.hint}
              onClick={() => change((current) => applyReadyRoute(current, track.id, route.id))}
              className="flex h-8 items-center gap-1 whitespace-nowrap rounded-md px-1 text-[13px] font-medium text-plum-200 transition-colors hover:bg-plum-700 hover:text-white"
            >
              {track.side === 'offense' ? <RouteIcon route={route} /> : null}
              {route.name}
            </button>
          ))}
        </div>
      ) : null}
      <p role="status" className="mt-2 text-[13px] leading-snug text-plum-300">
        {hint}
      </p>
    </section>
  );
}
