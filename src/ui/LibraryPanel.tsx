import { useState } from 'react';
import { LEARN_CARDS } from '../data/learn';
import { SPECIAL_PLAYS } from '../data/specialTeams';
import {
  STARTER_CONCEPTS,
  STARTER_COVERAGES,
  buildDefenseCall,
  buildStarterPlay,
  faceCoverage,
  identifyStarter,
  type StarterConceptId,
  type StarterCoverage,
} from '../data/starterPlays';
import { usePlayStore } from '../store/playStore';
import { playUnit, type PlayUnit } from '../types/play';
import { UnitTabs } from './UnitTabs';

const SELECT =
  'h-7 min-w-0 flex-1 rounded-lg bg-slate-900 px-2 text-[11px] font-semibold text-slate-100 ring-1 ring-white/10 outline-none focus:ring-emerald-400/50';

/**
 * Studio play library with a section per unit. In Offense you pick a concept
 * and the coverage it faces; in Defense you pick a coverage and the concept it
 * has to stop. Special Teams plays come with both sides set.
 */
export function LibraryPanel() {
  const play = usePlayStore((state) => state.play);
  const setPlay = usePlayStore((state) => state.setPlay);
  const closeLibrary = usePlayStore((state) => state.closeLibrary);
  const active = identifyStarter(play.id);
  const activeUnit = playUnit(play);
  const [unit, setUnit] = useState<PlayUnit>(activeUnit);
  const [coverage, setCoverage] = useState<StarterCoverage>(
    active?.coverage ?? STARTER_COVERAGES.find((c) => c === play.coverageTag) ?? 'Cover 2',
  );
  const [conceptId, setConceptId] = useState<StarterConceptId>(active?.conceptId ?? 'flood');

  const pickOffense = (id: StarterConceptId) => {
    setConceptId(id);
    setPlay(buildStarterPlay(id, coverage));
  };
  const pickDefense = (next: StarterCoverage) => {
    setCoverage(next);
    setPlay(buildDefenseCall(next, conceptId));
  };

  const items =
    unit === 'offense'
      ? STARTER_CONCEPTS.map((c) => ({
          id: c.id as string,
          name: c.name,
          tag: c.category as string,
          summary: c.summary,
          active: activeUnit === 'offense' && active?.conceptId === c.id,
          pick: () => pickOffense(c.id),
        }))
      : unit === 'defense'
        ? STARTER_COVERAGES.map((c) => {
            const card = LEARN_CARDS.find((l) => l.unit === 'defense' && l.id === c)!;
            return {
              id: c as string,
              name: c as string,
              tag: card.tag,
              summary: card.what,
              active: activeUnit === 'defense' && active?.coverage === c,
              pick: () => pickDefense(c),
            };
          })
        : SPECIAL_PLAYS.map((p) => ({
            id: p.id as string,
            name: p.name,
            tag: 'kick',
            summary: p.summary,
            active: play.id === `special-${p.id}`,
            pick: () => setPlay(p.build()),
          }));

  return (
    <aside
      aria-label="Play library"
      className="tl-scroll absolute left-3 top-3 z-20 max-h-[calc(100%-1.5rem)] w-[300px] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl border border-slate-700/80 bg-slate-950/90 p-3 shadow-2xl backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Play Library</h2>
        <button
          type="button"
          onClick={closeLibrary}
          aria-label="Close play library"
          className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 text-sm font-bold text-slate-400 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white"
        >
          ×
        </button>
      </div>

      <UnitTabs value={unit} onChange={setUnit} label="Library section" />

      {unit === 'offense' ? (
        <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
          Against
          <select
            className={SELECT}
            value={coverage}
            onChange={(event) => {
              const next = event.target.value as StarterCoverage;
              setCoverage(next);
              // Keeps the user's route edits on the play that is open.
              if (activeUnit === 'offense') setPlay(faceCoverage(play, next));
            }}
          >
            {STARTER_COVERAGES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      ) : null}
      {unit === 'defense' ? (
        <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
          Against
          <select
            className={SELECT}
            value={conceptId}
            onChange={(event) => {
              const next = event.target.value as StarterConceptId;
              setConceptId(next);
              if (activeUnit === 'defense') setPlay(buildDefenseCall(coverage, next));
            }}
          >
            {STARTER_CONCEPTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="mt-2 space-y-1.5">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            data-library-item={item.id}
            onClick={item.pick}
            aria-pressed={item.active}
            className={`block w-full rounded-lg border p-2 text-left transition ${
              item.active
                ? 'border-emerald-400/50 bg-emerald-400/[0.08]'
                : 'border-slate-800 bg-slate-900/60 hover:border-slate-600 hover:bg-slate-800/70'
            }`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100">{item.name}</span>
              <span className="shrink-0 text-[10px] text-slate-400">{item.tag}</span>
            </span>
            <span className="mt-0.5 block text-[10px] leading-snug text-slate-400">{item.summary}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
