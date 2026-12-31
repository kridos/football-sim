import { createPortal } from 'react-dom';
import { unitLabel } from '../data/learn';
import { groupByUnit, type PlaybookDocument } from '../data/playbookIO';
import { TEAM_LABEL } from '../data/teams';
import { assignmentLines } from '../playbook/diagram';
import { PlayDiagramSvg } from '../playbook/PlayDiagramSvg';
import { playUnit } from '../types/play';

/**
 * Printable playbook preview.
 *
 * Rendered into <body> (outside #root) so the browser print dialog prints only
 * these pages: the print stylesheet in index.css hides everything else.
 * "Print / Save as PDF" opens the browser print dialog, where the user can
 * pick a printer or save the playbook as a PDF file.
 */

// mx-auto centres the sheet when there is room and keeps its left edge reachable on small screens.
const PAGE =
  'print-page relative mx-auto flex h-[11in] w-[8.5in] shrink-0 flex-col overflow-hidden rounded-md bg-white p-[0.5in] text-slate-900 shadow-2xl';

export function PrintPreview({ playbook, onClose }: { playbook: PlaybookDocument; onClose: () => void }) {
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  // Printed in sections: offense, defense, special teams.
  const entries = groupByUnit(playbook.entries).flatMap((group) => group.entries);
  const pages = entries.length + 1;

  return createPortal(
    <div
      className="print-root tl-scroll fixed inset-0 z-[70] overflow-auto bg-slate-900/95 backdrop-blur"
      role="dialog"
      aria-modal="true"
      aria-label="Print preview"
    >
      <div className="print-toolbar sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-800 bg-slate-950/95 px-4 py-2.5">
        <div className="text-sm font-semibold text-slate-100">Print preview</div>
        <div className="text-[11px] text-slate-400">
          {playbook.name} · {pages} page{pages === 1 ? '' : 's'}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            title="Open the browser print dialog to print or save as PDF"
            className="flex h-8 items-center rounded-lg bg-emerald-400 px-3 text-xs font-bold text-slate-950 transition hover:bg-emerald-300 active:scale-95"
          >
            Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 items-center rounded-lg bg-slate-900 px-3 text-xs font-semibold text-slate-200 ring-1 ring-white/10 transition hover:bg-slate-800 active:scale-95"
          >
            Close
          </button>
        </div>
      </div>

      <div className="print-pages flex flex-col gap-6 px-4 py-6">
        {/* Cover page with the contents list */}
        <article className={PAGE} aria-label="Playbook cover page">
          <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#4B2E83]">
            {TEAM_LABEL}
          </div>
          <h1 className="mt-2 text-4xl font-black leading-tight text-slate-900">{playbook.name}</h1>
          <div className="mt-1 text-sm text-slate-500">{date}</div>

          <div className="mt-8 border-t-2 border-[#4B2E83] pt-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Contents</div>
            {playbook.entries.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No plays yet. Use "Add current play" to save plays, then print them again.
              </p>
            ) : (
              <ol className="mt-2 space-y-1.5">
                {entries.map((entry, index) => (
                  <li key={entry.id} className="flex items-baseline gap-2 text-sm">
                    <span className="w-6 font-bold text-[#4B2E83]">{index + 1}.</span>
                    <span className="font-semibold text-slate-900">{entry.play.name}</span>
                    <span className="ml-auto text-xs text-slate-500">
                      {unitLabel(playUnit(entry.play))} · {entry.play.coverageTag}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="mt-auto flex items-center justify-between text-[10px] text-slate-400">
            <span>Purple = offense · Gold = defense</span>
            <span>Made with Gridiron Studio</span>
          </div>
        </article>

        {/* One page per play: diagram + assignments */}
        {entries.map((entry, index) => {
          const play = entry.play;
          return (
            <article key={entry.id} className={PAGE} aria-label={`Play ${index + 1}: ${play.name}`}>
              <header className="flex items-end justify-between gap-3 border-b-2 border-[#4B2E83] pb-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#4B2E83]">
                    {unitLabel(playUnit(play))} · Play {index + 1}
                  </div>
                  <h2 className="truncate text-2xl font-black leading-tight text-slate-900">{play.name}</h2>
                </div>
                <div className="shrink-0 text-right text-[11px] text-slate-500">
                  <div className="font-bold uppercase tracking-wider text-slate-700">{play.coverageTag}</div>
                  <div>
                    {play.category} · snap at {play.snapTime.toFixed(1)} s
                  </div>
                </div>
              </header>

              <div className="mt-3 flex h-[5.5in] items-center justify-center">
                <PlayDiagramSvg
                  play={play}
                  theme="paper"
                  liveTime={null}
                  className="h-full w-full"
                  title={`${play.name} diagram`}
                />
              </div>

              <section className="mt-3">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Assignments</h3>
                <ul className="mt-1 space-y-0.5">
                  {assignmentLines(play).map((line, lineIndex) => (
                    <li key={lineIndex} className="text-[10.5px] leading-snug text-slate-800">
                      {line}
                    </li>
                  ))}
                </ul>
              </section>

              <footer className="mt-auto flex items-center justify-between pt-2 text-[10px] text-slate-400">
                <span>Washington Huskies offense (purple) vs defense (gold)</span>
                <span>
                  {playbook.name} · {index + 1} / {playbook.entries.length}
                </span>
              </footer>
            </article>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
