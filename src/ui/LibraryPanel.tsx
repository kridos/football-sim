import { useEffect, useMemo, useState } from 'react';
import { GUIDE_GROUPS, matchup } from '../data/guide';
import { LEARN_CARDS, type LearnCard } from '../data/learn';
import { STARTER_COVERAGES, buildDefenseCall, buildStarterPlay, identifyStarter, type StarterConceptId, type StarterCoverage } from '../data/starterPlays';
import { lessonDiagram } from '../learn/lessonDiagram';
import { PlayDiagramSvg } from '../playbook/PlayDiagramSvg';
import { usePlayStore } from '../store/playStore';
import { playUnit, type PlayUnit } from '../types/play';
import { SECONDARY, SELECT } from './controls';
import { UnitTabs } from './UnitTabs';

function PlayTile({ card, note, active, onPick }: { card: LearnCard; note?: string; active: boolean; onPick: () => void }) {
  const diagram = useMemo(() => lessonDiagram(card.build(), card.unit), [card]);
  return (
    <button
      type="button"
      data-library-item={card.id}
      onClick={onPick}
      aria-pressed={active}
      className={`flex flex-col overflow-hidden rounded-md text-left transition-colors ${
        active ? 'bg-plum-800 outline-3 outline-gold-400' : 'bg-plum-900 hover:bg-plum-800'
      }`}
    >
      <PlayDiagramSvg play={diagram} showLabels={false} title={`${card.name} diagram`} className="w-full" />
      <span className="block w-full p-3">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-lg font-bold leading-tight text-white">{card.name}</span>
          {note ? <span className="shrink-0 text-xs font-semibold text-green-300">{note}</span> : null}
        </span>
        <span className="mt-1 block text-[13px] leading-snug text-plum-200">{card.what}</span>
      </span>
    </button>
  );
}

/** The play picker: every play as a picture, grouped by type, like calling a play in the huddle. */
export function LibraryPanel() {
  const play = usePlayStore((state) => state.play);
  const setPlay = usePlayStore((state) => state.setPlay);
  const closeLibrary = usePlayStore((state) => state.closeLibrary);
  const starter = identifyStarter(play.id);
  const [unit, setUnit] = useState<PlayUnit>(playUnit(play));
  const [coverage, setCoverage] = useState<StarterCoverage>(
    starter?.coverage ?? STARTER_COVERAGES.find((c) => c === play.coverageTag) ?? 'Cover 3',
  );
  const cards = LEARN_CARDS.filter((card) => card.unit === unit);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLibrary();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeLibrary]);

  const pick = (card: LearnCard) => {
    setPlay(
      card.unit === 'offense'
        ? buildStarterPlay(card.id as StarterConceptId, coverage)
        : card.unit === 'defense'
          ? buildDefenseCall(card.id as StarterCoverage, starter?.conceptId ?? 'flood')
          : card.build(),
    );
    closeLibrary();
  };

  const isActive = (card: LearnCard) =>
    playUnit(play) === card.unit &&
    (card.unit === 'offense' ? starter?.conceptId : card.unit === 'defense' ? starter?.coverage : play.id.replace('special-', '')) === card.id;

  return (
    <section aria-label="Choose a play" className="tl-scroll absolute inset-0 z-20 overflow-y-auto bg-plum-950 px-4 pb-8">
      <div className="mx-auto max-w-6xl">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 bg-plum-950 py-3">
          <h2 className="mr-2 text-2xl font-bold text-white">Choose a play</h2>
          <UnitTabs value={unit} onChange={setUnit} label="Type of play" />
          {unit === 'offense' ? (
            <label className="flex items-center gap-2 text-sm text-plum-300">
              against
              <select className={SELECT} value={coverage} onChange={(event) => setCoverage(event.target.value as StarterCoverage)}>
                {STARTER_COVERAGES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          ) : null}
          <button type="button" onClick={closeLibrary} className={`${SECONDARY} ml-auto`}>
            Close
          </button>
        </div>
        {GUIDE_GROUPS.map((group) => {
          const tiles = cards.filter((card) => group.ids.includes(card.id));
          return tiles.length === 0 ? null : (
            <section key={group.title} className="mt-4">
              <h3 className="text-lg font-bold text-plum-100">{group.title}</h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tiles.map((card) => (
                  <PlayTile
                    key={card.id}
                    card={card}
                    note={unit === 'offense' && matchup(card.id as StarterConceptId, coverage).grade === 'good' ? 'Good call' : undefined}
                    active={isActive(card)}
                    onPick={() => pick(card)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
