import { useEffect, useMemo, useRef, useState } from 'react';
import { GUIDE_GROUPS, POSITIONS, TERMS, lessonFor, matchup, matchupsFor, type MatchupGrade } from '../data/guide';
import { LEARN_CARDS, type LearnCard } from '../data/learn';
import { STARTER_COVERAGES, buildDefenseCall, buildStarterPlay, type StarterConceptId, type StarterCoverage } from '../data/starterPlays';
import { PlayDiagramSvg } from '../playbook/PlayDiagramSvg';
import { usePlayStore } from '../store/playStore';
import type { PlayDocument } from '../types/play';
import { PRIMARY, SECONDARY, SELECT } from '../ui/controls';
import { lessonDiagram } from './lessonDiagram';

const card = (id: string): LearnCard => LEARN_CARDS.find((c) => c.id === id)!;

const GRADE: Record<MatchupGrade, { label: string; cell: string }> = {
  good: { label: 'Good', cell: 'bg-green-300 text-green-950' },
  even: { label: 'Even', cell: 'bg-plum-800 text-plum-200' },
  bad: { label: 'Tough', cell: 'bg-rose-300 text-rose-950' },
};

type Open = (id: string) => void;

function PlayLink({ id, onOpen }: { id: string; onOpen: Open }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(id)}
      className="text-left font-semibold text-white underline decoration-gold-400 decoration-2 underline-offset-4 hover:text-gold-300"
    >
      {card(id).name}
    </button>
  );
}

function PlayList({ title, rows, onOpen }: { title: string; rows: { id: string; why: string }[]; onOpen: Open }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 className="text-xl font-bold text-white">{title}</h3>
      <dl className="mt-2 space-y-3">
        {rows.map((row) => (
          <div key={row.id}>
            <dt>
              <PlayLink id={row.id} onOpen={onOpen} />
            </dt>
            <dd className="mt-0.5 leading-snug text-plum-200">{row.why}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function usePlayActions() {
  const setPlay = usePlayStore((state) => state.setPlay);
  const setScreen = usePlayStore((state) => state.setScreen);
  const setPlaying = usePlayStore((state) => state.setPlaying);
  return {
    watch: (play: PlayDocument) => {
      setPlay(play);
      setScreen('studio');
      setPlaying(true);
    },
    run: (play: PlayDocument) => {
      setPlay(play);
      setScreen('game');
    },
  };
}

function Lesson({ id, onOpen }: { id: string; onOpen: Open }) {
  const item = card(id);
  const lesson = lessonFor(id);
  const { good, bad } = matchupsFor(id);
  const { watch, run } = usePlayActions();
  const diagram = useMemo(() => lessonDiagram(item.build(), item.unit), [item]);
  const defense = item.unit === 'defense';

  return (
    <article data-learn={id}>
      <h2 className="text-4xl font-bold leading-none text-white">{item.name}</h2>
      <p className="mt-3 max-w-[65ch] text-lg leading-snug text-plum-100">{item.what}</p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <figure>
          <PlayDiagramSvg play={diagram} title={`${item.name} diagram`} className="w-full rounded-md" />
          <figcaption className="mt-2 text-[13px] text-plum-300">
            {item.unit === 'special'
              ? 'Purple is the kicking team. Gold is the return team.'
              : defense
                ? 'Gold is the defense, with dashed lines showing where each player goes. Purple is the offense.'
                : 'Purple is the offense. Gold is the defense. Colored lines are receivers, numbered in the order the quarterback looks at them.'}
          </figcaption>
        </figure>
        <div>
          <h3 className="text-xl font-bold text-white">What it is for</h3>
          <p className="mt-1 leading-snug text-plum-100">{lesson.why}</p>
          <h3 className="mt-5 text-xl font-bold text-white">When to call it</h3>
          <p className="mt-1 leading-snug text-plum-100">{item.when}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" onClick={() => run(item.build())} className={PRIMARY}>
              Play it yourself
            </button>
            <button type="button" onClick={() => watch(item.build())} className={SECONDARY}>
              Watch it in 3D
            </button>
          </div>
        </div>
      </div>

      <section className="mt-8 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div>
          <h3 className="text-xl font-bold text-white">How it works</h3>
          <ol className="mt-2 list-decimal space-y-2 pl-6 leading-snug text-plum-100 marker:font-bold marker:text-gold-400">
            {lesson.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div>
          <h3 className="text-xl font-bold text-white">What to watch</h3>
          <p className="mt-1 leading-snug text-plum-100">{item.watch}</p>
        </div>
      </section>

      <div className="mt-8 grid gap-8 border-t border-plum-700 pt-6 md:grid-cols-3">
        <PlayList title={defense ? 'Stops these plays' : 'Works well against'} rows={good} onOpen={onOpen} />
        <PlayList title={defense ? 'Gets beaten by' : 'Struggles against'} rows={bad} onOpen={onOpen} />
        <PlayList title={defense ? 'Mix it with' : 'Call it with'} rows={lesson.pairs} onOpen={onOpen} />
      </div>
    </article>
  );
}

/** Every offense play against every coverage, laid out like the sheet a coach holds on the sideline. */
function CallSheet({ onOpen }: { onOpen: Open }) {
  const [picked, setPicked] = useState<{ concept: StarterConceptId; coverage: StarterCoverage }>({ concept: 'smash', coverage: 'Cover 2' });
  const { watch, run } = usePlayActions();
  const chosen = matchup(picked.concept, picked.coverage);
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-separate border-spacing-0.5 text-sm">
          <caption className="sr-only">How each offense play does against each coverage</caption>
          <thead>
            <tr>
              <td />
              {STARTER_COVERAGES.map((c) => (
                <th key={c} scope="col" className="px-1 pb-2 align-bottom">
                  <PlayLink id={c} onOpen={onOpen} />
                </th>
              ))}
            </tr>
          </thead>
          {GUIDE_GROUPS.filter((g) => card(g.ids[0]).unit === 'offense').map((group) => (
            <tbody key={group.title}>
              <tr>
                <th colSpan={7} scope="colgroup" className="pt-3 text-left text-[13px] font-medium text-plum-300">
                  {group.title}
                </th>
              </tr>
              {group.ids.map((id) => (
                <tr key={id}>
                  <th scope="row" className="whitespace-nowrap pr-3 text-left">
                    <PlayLink id={id} onOpen={onOpen} />
                  </th>
                  {STARTER_COVERAGES.map((coverage) => {
                    const grade = GRADE[matchup(id as StarterConceptId, coverage).grade];
                    const on = picked.concept === id && picked.coverage === coverage;
                    return (
                      <td key={coverage} className="p-0">
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${card(id).name} against ${coverage}: ${grade.label}`}
                          onClick={() => setPicked({ concept: id as StarterConceptId, coverage })}
                          className={`h-9 w-full font-semibold ${grade.cell} ${on ? 'relative z-10 outline-3 outline-gold-400' : 'hover:brightness-110'}`}
                        >
                          {grade.label}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md bg-plum-900 p-4" aria-live="polite">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="text-xl font-bold text-white">
            {card(picked.concept).name} against {picked.coverage}
          </h3>
          <p className="mt-1 leading-snug text-plum-100">{chosen.why}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => run(buildStarterPlay(picked.concept, picked.coverage))} className={PRIMARY}>
            Play the offense
          </button>
          <button type="button" onClick={() => run(buildDefenseCall(picked.coverage, picked.concept))} className={SECONDARY}>
            Play the defense
          </button>
          <button type="button" onClick={() => watch(buildDefenseCall(picked.coverage, picked.concept))} className={SECONDARY}>
            Watch it
          </button>
        </div>
      </div>
    </div>
  );
}

function Basics({ onOpen }: { onOpen: Open }) {
  return (
    <div>
      <h2 className="text-4xl font-bold leading-none text-white">Which play beats which defense?</h2>
      <p className="mt-3 max-w-[65ch] text-lg leading-snug text-plum-100">
        No play works against everything. The offense gets four tries to gain ten yards, and each try is a guess about what the
        defense will do. Pick a square to see why, or a name to read about it.
      </p>
      <div className="mt-6">
        <CallSheet onOpen={onOpen} />
      </div>
      <p className="mt-2 text-[13px] text-plum-300">
        These are general football rules of thumb. Good players and good timing can beat any of them.
      </p>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section>
          <h2 className="text-2xl font-bold text-white">Who is who</h2>
          <dl className="mt-3 space-y-3">
            {POSITIONS.map(([short, name, job]) => (
              <div key={short} className="grid grid-cols-[6.5rem_1fr] gap-3 leading-snug">
                <dt className="font-bold text-gold-300">{short}</dt>
                <dd className="text-plum-200">
                  <span className="font-semibold text-white">{name}.</span> {job}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2 className="text-2xl font-bold text-white">Words you will see</h2>
          <dl className="mt-3 space-y-3">
            {TERMS.map(([term, meaning]) => (
              <div key={term} className="leading-snug">
                <dt className="inline font-semibold text-white">{term}. </dt>
                <dd className="inline text-plum-200">{meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

/** The Play guide: what each play is, why it exists, what it beats and what goes with it. */
export function LearnScreen() {
  const [openId, setOpenId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Newer browsers return a promise here, which must not reach React as a clean-up function.
    scrollRef.current?.scrollTo(0, 0);
  }, [openId]);

  const item = (id: string | null, name: string) => (
    <button
      key={name}
      type="button"
      aria-current={openId === id ? 'page' : undefined}
      onClick={() => setOpenId(id)}
      className={`block w-full rounded px-3 py-1.5 text-left text-[15px] transition-colors ${
        openId === id ? 'bg-plum-50 font-semibold text-plum-950' : 'text-plum-100 hover:bg-plum-800'
      }`}
    >
      {name}
    </button>
  );

  return (
    <div className="flex h-full flex-col md:flex-row">
      <nav aria-label="Plays in the guide" className="tl-scroll hidden w-60 shrink-0 overflow-y-auto bg-plum-900 p-3 md:block">
        {item(null, 'Start here')}
        {GUIDE_GROUPS.map((group) => (
          <section key={group.title} className="mt-4">
            <h2 className="px-3 pb-1 text-[15px] font-bold text-plum-300" title={group.about}>
              {group.title}
            </h2>
            {group.ids.map((id) => item(id, card(id).name))}
          </section>
        ))}
      </nav>
      <label className="flex items-center gap-2 bg-plum-900 px-4 py-2 text-sm text-plum-200 md:hidden">
        Read about
        <select className={`${SELECT} flex-1`} value={openId ?? ''} onChange={(event) => setOpenId(event.target.value || null)}>
          <option value="">Start here</option>
          {GUIDE_GROUPS.map((group) => (
            <optgroup key={group.title} label={group.title}>
              {group.ids.map((id) => (
                <option key={id} value={id}>
                  {card(id).name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div ref={scrollRef} className="tl-scroll min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-6 md:px-8">
          {openId ? <Lesson key={openId} id={openId} onOpen={setOpenId} /> : <Basics onOpen={setOpenId} />}
        </div>
      </div>
    </div>
  );
}
