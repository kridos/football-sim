import {
  STARTER_CONCEPTS,
  STARTER_COVERAGE_LABELS,
  STARTER_COVERAGES,
  identifyStarter,
} from '../data/starterPlays';
import { usePlayStore } from '../store/playStore';

/**
 * Starter play library: pass concepts, runs, play-action, screens and RPOs,
 * each with zone and man coverage buttons (Cover 2, 3, 4, Cover 1, Cover 0 and
 * the Double A Blitz). One click loads that concept vs that coverage. The
 * category tag shows the play type.
 */
export function LibraryPanel() {
  const playId = usePlayStore((state) => state.play.id);
  const loadStarter = usePlayStore((state) => state.loadStarter);
  const closeLibrary = usePlayStore((state) => state.closeLibrary);
  const active = identifyStarter(playId);

  return (
    <aside
      aria-label="Play library"
      className="tl-scroll absolute left-3 top-3 z-20 max-h-[calc(100%-1.5rem)] w-[300px] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl border border-slate-700/80 bg-slate-950/90 p-3 shadow-2xl backdrop-blur"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Play Library</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">Pick a concept, then a coverage.</p>
        </div>
        <button
          type="button"
          onClick={closeLibrary}
          aria-label="Close play library"
          className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 text-sm font-bold text-slate-400 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white"
        >
          ×
        </button>
      </div>

      <div className="space-y-2">
        {STARTER_CONCEPTS.map((concept) => {
          const conceptActive = active?.conceptId === concept.id;
          return (
            <div
              key={concept.id}
              data-concept={concept.id}
              className={`rounded-lg border p-2 ${
                conceptActive
                  ? 'border-emerald-400/50 bg-emerald-400/[0.06]'
                  : 'border-slate-800 bg-slate-900/60'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xs font-semibold text-slate-100">{concept.name}</div>
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  {concept.category}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] leading-snug text-slate-400">{concept.summary}</div>
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {STARTER_COVERAGES.map((coverage) => {
                  const isActive = conceptActive && active?.coverage === coverage;
                  return (
                    <button
                      key={coverage}
                      type="button"
                      onClick={() => loadStarter(concept.id, coverage)}
                      aria-pressed={isActive}
                      title={`Load ${concept.name} — ${coverage}`}
                      className={`flex-1 rounded-md px-1.5 py-1 text-[10px] font-semibold ring-1 transition active:scale-95 ${
                        isActive
                          ? 'bg-emerald-400 text-slate-950 ring-emerald-300'
                          : 'bg-slate-950/70 text-slate-300 ring-white/10 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {STARTER_COVERAGE_LABELS[coverage]}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
