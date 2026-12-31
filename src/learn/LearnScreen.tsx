import { useMemo, useState } from 'react';
import { LEARN_CARDS, type LearnCard } from '../data/learn';
import { PlayDiagramSvg } from '../playbook/PlayDiagramSvg';
import { usePlayStore } from '../store/playStore';
import type { PlayDocument, PlayUnit } from '../types/play';
import { UnitTabs } from '../ui/UnitTabs';

const BUTTON = 'flex h-8 flex-1 items-center justify-center rounded-lg px-3 text-xs font-bold transition active:scale-95';

/** Only the side being taught shows its routes. The other side stays as dots. */
function lessonDiagram(play: PlayDocument, unit: PlayUnit): PlayDocument {
  if (unit === 'special') return play;
  const other = unit === 'offense' ? 'defense' : 'offense';
  return { ...play, [other]: play[other].map((track) => ({ ...track, segments: [] })) };
}

function Card({ card }: { card: LearnCard }) {
  const setPlay = usePlayStore((state) => state.setPlay);
  const setScreen = usePlayStore((state) => state.setScreen);
  const setPlaying = usePlayStore((state) => state.setPlaying);
  const diagram = useMemo(() => lessonDiagram(card.build(), card.unit), [card]);

  return (
    <article className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-3" data-learn={card.id}>
      <PlayDiagramSvg play={diagram} showLabels={false} title={`${card.name} diagram`} className="w-full rounded-lg" />
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-100">{card.name}</h3>
        <span className="text-[11px] text-slate-400">{card.tag}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-200">{card.what}</p>
      <dl className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
        <div>
          <dt className="font-semibold text-emerald-300">When teams use it</dt>
          <dd>{card.when}</dd>
        </div>
        <div>
          <dt className="font-semibold text-amber-300">What to watch</dt>
          <dd>{card.watch}</dd>
        </div>
      </dl>
      <div className="mt-auto flex gap-2 pt-3">
        <button
          type="button"
          onClick={() => {
            setPlay(card.build());
            setScreen('studio');
            setPlaying(true);
          }}
          className={`${BUTTON} bg-emerald-400 text-slate-950 hover:bg-emerald-300`}
        >
          Watch in 3D
        </button>
        {card.unit === 'offense' && card.tag !== 'run' ? (
          <button
            type="button"
            onClick={() => {
              setPlay(card.build());
              setScreen('game');
            }}
            className={`${BUTTON} bg-slate-800 text-slate-100 ring-1 ring-white/10 hover:bg-slate-700`}
          >
            Play it
          </button>
        ) : null}
      </div>
    </article>
  );
}

/** A picture book of play types for people who are new to football. */
export function LearnScreen() {
  const [unit, setUnit] = useState<PlayUnit>('offense');
  return (
    <div className="tl-scroll h-full overflow-y-auto bg-slate-950 p-4">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-100">Learn the plays</h2>
            <p className="text-xs text-slate-400">Purple is the offense or kicking team. Gold is the defense or return team.</p>
          </div>
          <div className="w-[320px] max-w-full">
            <UnitTabs value={unit} onChange={setUnit} label="Play type" />
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LEARN_CARDS.filter((card) => card.unit === unit).map((card) => (
            <Card key={card.id} card={card} />
          ))}
        </div>
      </div>
    </div>
  );
}
