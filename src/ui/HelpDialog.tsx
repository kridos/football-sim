import { useEffect, useRef, useState, type ReactNode } from 'react';
import { COUNTING } from '../visits';
import { Key, SECONDARY } from './controls';

export type HelpTopic = 'start' | 'studio' | 'playbook' | 'learn' | 'game';

type Row = readonly [term: ReactNode, text: string];

const TOPICS: { id: HelpTopic; label: string; intro: string; rows: Row[]; more?: { title: string; rows: Row[] }[] }[] = [
  {
    id: 'start',
    label: 'Start here',
    intro: 'Watch football plays in 3D, draw your own, and play them as anybody on the field.',
    rows: [
      ['Choose a play', 'Opens every play as a picture: offense, defense and special teams.'],
      ['Studio', 'Watch the open play on the 3D field.'],
      ['Playbook', 'Draw routes from above, write notes, save your plays and print them.'],
      ['Play guide', 'Read what each play is for, what it beats and what goes with it.'],
      ['Play it', 'Step onto the field and run the open play yourself.'],
    ],
    more: [
      {
        title: 'Words you will see',
        rows: [
          ['Line of scrimmage', 'Where the ball starts. LOS on the diagrams.'],
          ['Snap', 'The ball is passed back and the play begins.'],
          ['Motion', 'A player who moves before the snap. Drawn with dashes.'],
          ['Read', 'A receiver the quarterback checks. The numbers show the order.'],
          ['Man and zone', 'In man, a defender follows one receiver. In zone, he guards an area.'],
        ],
      },
    ],
  },
  {
    id: 'studio',
    label: 'Studio',
    intro: 'Watch the play from any angle.',
    rows: [
      ['Look around', 'Drag the field to turn it, and scroll to zoom.'],
      [<Key key="k">Space</Key>, 'Play or pause. The bar at the bottom moves through the play and slows it down.'],
      ['Against', 'Change the defense or the offense that the play faces.'],
      ['Show routes', 'Draws the routes on the grass before the snap.'],
      ['Edit routes', 'Pick a player, then drag the rings or choose a ready-made route.'],
      ['Edit timing', 'Shows when each move starts and ends. Drag the blocks to change that.'],
      ['More', 'Flip the play, copy it, or keep it as a file.'],
    ],
  },
  {
    id: 'playbook',
    label: 'Playbook',
    intro: 'Draw your own version of a play. Click a player first, then change his route.',
    rows: [
      ['Ready-made routes', 'Slant, out, post, wheel and more. One click replaces the whole route.'],
      ['Add a break', 'Drag a plus on the route to where he should cut.'],
      ['Make a curve', 'Click a point, then choose Curve. Squares are sharp breaks and circles are curves.'],
      ['Add to the end', 'Carries the route on. Drag the new point where you want it.'],
      ['Remove point', 'Takes out the point you clicked.'],
      ['Line up', 'Drag the player himself. His route moves with him.'],
      ['Undo', 'Takes back your last change to a route.'],
      ['Defense', 'Give a defender a zone, or send him to rush. A man defender follows his receiver.'],
      ['Good against and Notes', 'Your own words. They are saved and printed with the play.'],
      ['Save to playbook', 'Keeps the play in this browser. Download makes a copy you can move to another computer.'],
    ],
  },
  {
    id: 'learn',
    label: 'Play guide',
    intro: 'What each play is for, in words and a simple picture.',
    rows: [
      ['The chart', 'Compares every offense play with every defense. Pick a square to read why.'],
      ['A play page', 'How it works, what it beats, what stops it and what to call with it.'],
      ['Watch it', 'Opens that matchup in the Studio.'],
      ['Play it yourself', 'Puts you on the field in that matchup.'],
      ['Good to know', 'The matchups are rules of thumb. A good player can still win a bad one.'],
    ],
  },
  {
    id: 'game',
    label: 'Playing',
    intro: 'Choose who to be under Play as, then start. The bar at the bottom always shows what you can do.',
    rows: [
      ['Mouse', 'Aim and look around.'],
      ['Click', 'Throw, catch, block, tackle or kick.'],
      [<span key="k" className="flex gap-1"><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key></span>, 'Run.'],
      [<Key key="k">Space</Key>, 'Hand off or pitch on option plays. Fair catch on a punt or kickoff.'],
      [<span key="k" className="flex items-center gap-1"><Key>1</Key>to<Key>5</Key></span>, 'Pick a receiver, when Aim is Automatic.'],
      [<Key key="k">V</Key>, 'First person or third person.'],
      [<Key key="k">R</Key>, 'Run the play again.'],
      [<Key key="k">Esc</Key>, 'Pause and get your cursor back.'],
    ],
    more: [
      {
        title: 'On defense',
        rows: [
          ['White ring', 'Your man or your zone. You do your job until you press a movement key.'],
          ['Click', 'Dive at the ball carrier, go for a pass, or get off a block with a few fast clicks.'],
        ],
      },
      {
        title: 'On kicks',
        rows: [
          ['Kicker and punter', 'Aim, then click while the bar is in the gold.'],
          ['Returner', 'Get to the ring and click as the ball arrives, then run.'],
          ['Rusher', 'Get to the ball and click to block the kick.'],
        ],
      },
    ],
  },
];

function Rows({ rows }: { rows: readonly Row[] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,10rem)_1fr] gap-x-4 gap-y-3 text-[15px] leading-snug">
      {rows.map(([term, text], i) => (
        <div key={i} className="contents">
          <dt className="font-semibold text-white">{term}</dt>
          <dd className="text-plum-200">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** How to use the site, one tab per section. Opens on the section you are in. */
export function HelpButton({ topic, label = 'Help', className }: { topic: HelpTopic; label?: string; className: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<HelpTopic | null>(null);
  const shown = TOPICS.find((t) => t.id === open);

  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(topic)} className={className}>
        {label}
      </button>
      <dialog
        ref={ref}
        aria-label="Help"
        onClose={() => setOpen(null)}
        onClick={(event) => {
          // The backdrop belongs to the dialog element itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        // The page behind has its own keys: Space, R, V and the arrows.
        onKeyDown={(event) => event.nativeEvent.stopImmediatePropagation()}
        className="m-auto max-h-[85dvh] w-[640px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg bg-plum-950 p-0 text-plum-100 shadow-2xl backdrop:bg-black/60"
      >
        {shown ? (
          <div className="flex max-h-[85dvh] flex-col">
            <div className="flex items-center justify-between gap-3 px-5 pt-4">
              <h2 className="text-3xl font-bold leading-none text-white">Help</h2>
              <button type="button" className={SECONDARY} onClick={() => ref.current?.close()}>
                Close
              </button>
            </div>
            <nav aria-label="Help topics" className="mt-3 flex flex-wrap gap-1 px-4">
              {TOPICS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={t.id === shown.id}
                  onClick={() => setOpen(t.id)}
                  className={`h-9 rounded-md px-3 text-sm font-semibold transition-colors ${
                    t.id === shown.id ? 'bg-plum-50 text-plum-950' : 'text-plum-200 hover:bg-plum-800 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
            <div className="tl-scroll mt-3 overflow-y-auto border-t border-plum-800 px-5 py-4">
              <p className="mb-4 text-base text-plum-100">{shown.intro}</p>
              <Rows rows={shown.rows} />
              {shown.more?.map((part) => (
                <section key={part.title} className="mt-6">
                  <h3 className="mb-3 text-xl font-bold text-white">{part.title}</h3>
                  <Rows rows={part.rows} />
                </section>
              ))}
              {shown.id === 'start' ? (
                <p className="mt-6 text-[13px] leading-snug text-plum-400">
                  Your plays and notes stay in this browser.
                  {COUNTING ? ' The site counts visits with GoatCounter, without cookies.' : ''} A fan-made project with a made-up team. Not
                  connected to any school, league or game company.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
