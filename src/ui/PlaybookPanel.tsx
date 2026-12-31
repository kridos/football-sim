import { useRef, useState } from 'react';
import { downloadPlaybookJson, groupByUnit, parsePlaybookJson, type PlaybookDocument } from '../data/playbookIO';
import { usePlaybookStore } from '../store/playbookStore';
import { usePlayStore } from '../store/playStore';
import { playUnit } from '../types/play';
import { PrintPreview } from './PrintPreview';
import { UnitTabs } from './UnitTabs';

const BUTTON =
  'flex h-7 items-center justify-center rounded-lg px-2.5 text-[11px] font-semibold ring-1 ring-white/10 transition active:scale-95';
const BUTTON_IDLE = `${BUTTON} bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white`;

/**
 * Playbook sidebar: name the playbook, add the current play, load or remove
 * saved plays, import / save the playbook as a JSON file, and print it.
 */
export function PlaybookPanel() {
  const play = usePlayStore((state) => state.play);
  const setPlay = usePlayStore((state) => state.setPlay);
  const setUnit = usePlayStore((state) => state.setUnit);
  const setNotice = usePlayStore((state) => state.setNotice);
  const playbook = usePlaybookStore((state) => state.playbook);
  const addPlay = usePlaybookStore((state) => state.addPlay);
  const removeEntry = usePlaybookStore((state) => state.removeEntry);
  const rename = usePlaybookStore((state) => state.rename);
  const replace = usePlaybookStore((state) => state.replace);

  const [printOpen, setPrintOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = playbook.entries.some((entry) => entry.id === play.id);

  const addCurrent = () => {
    const action = addPlay(play);
    setNotice('ok', action === 'added' ? `Added "${play.name}" to the playbook.` : `Updated "${play.name}" in the playbook.`);
  };

  const saveFile = () => {
    const fileName = downloadPlaybookJson(playbook);
    setNotice('ok', `Saved ${fileName}.`);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const result = parsePlaybookJson(text);
      if (result.ok) {
        replace(result.playbook);
        setNotice('ok', `Loaded playbook "${result.playbook.name}" with ${result.playbook.entries.length} play${result.playbook.entries.length === 1 ? '' : 's'}.`);
      } else {
        setNotice('error', `Import failed: ${result.error}`);
      }
    } catch {
      setNotice('error', 'Import failed: the file could not be read.');
    }
  };

  const load = (entryPlay: PlaybookDocument['entries'][number]['play']) => {
    setPlay(entryPlay);
    setNotice('ok', `Loaded "${entryPlay.name}" from the playbook.`);
  };

  return (
    <aside
      aria-label="Playbook"
      className="tl-scroll flex w-[300px] shrink-0 flex-col overflow-y-auto border-r border-slate-800 bg-slate-950/85 p-3"
    >
      <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Playbook</h2>
      <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
        Save your plays here. Print them or save the playbook as a file.
      </p>

      <label className="mt-3 block">
        <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">Playbook name</span>
        <input
          type="text"
          aria-label="Playbook name"
          value={playbook.name}
          maxLength={60}
          onChange={(event) => rename(event.target.value)}
          onBlur={(event) => {
            if (event.target.value.trim() === '') rename('Huskies Playbook');
          }}
          className="mt-1 h-8 w-full rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-slate-100 ring-1 ring-white/10 outline-none focus:ring-emerald-400/50"
        />
      </label>

      <div className="mt-3">
        <div className="mb-1 text-[11px] text-slate-400">Save this play under</div>
        <UnitTabs value={playUnit(play)} onChange={setUnit} label="Save this play under" />
      </div>

      <button
        type="button"
        onClick={addCurrent}
        title={saved ? 'This play is already saved: save again to update it' : 'Save the current play in the playbook'}
        className="mt-3 flex h-8 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-400 px-3 text-xs font-bold text-slate-950 transition hover:bg-emerald-300 active:scale-95"
      >
        {saved ? 'Update saved play' : 'Add current play'}
      </button>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button type="button" onClick={saveFile} title="Download the playbook as a JSON file" className={BUTTON_IDLE}>
          Save file
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} title="Load a playbook from a JSON file" className={BUTTON_IDLE}>
          Import
        </button>
        <button
          type="button"
          onClick={() => setPrintOpen(true)}
          title="Preview and print the playbook, or save it as a PDF"
          className={`${BUTTON} bg-amber-400/15 text-amber-300 ring-amber-400/30 hover:bg-amber-400/25`}
        >
          Print
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        aria-label="Import playbook JSON"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void importFile(file);
        }}
      />

      <div className="mt-4 flex items-center justify-between">
        <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">Saved plays</span>
        <span className="text-[10px] tabular-nums text-slate-400">{playbook.entries.length}</span>
      </div>

      {playbook.entries.length === 0 ? (
        <p className="mt-2 rounded-lg border border-dashed border-slate-700 p-3 text-[11px] leading-snug text-slate-400">
          No saved plays yet. Pick a play, edit it here, then press "Add current play".
        </p>
      ) : (
        groupByUnit(playbook.entries).map((group) => (
          <section key={group.id} className="mt-3" data-unit={group.id}>
            <h3 className="flex justify-between text-[11px] font-semibold text-slate-300">
              {group.label}
              <span className="tabular-nums text-slate-500">{group.entries.length}</span>
            </h3>
            {group.entries.length === 0 ? (
              <p className="mt-1 text-[11px] text-slate-500">Nothing saved here yet.</p>
            ) : (
              <ul className="mt-1 space-y-1.5" aria-label={`Saved plays: ${group.label}`}>
                {group.entries.map((entry, index) => {
                  const isCurrent = entry.id === play.id;
                  return (
                    <li
                      key={entry.id}
                      data-play-id={entry.id}
                      className={`rounded-lg border p-2 ${
                        isCurrent ? 'border-emerald-400/50 bg-emerald-400/[0.06]' : 'border-slate-800 bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-start gap-1.5">
                        <span className="mt-0.5 w-4 shrink-0 text-[10px] font-bold tabular-nums text-slate-500">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-slate-100" title={entry.play.name}>
                            {entry.play.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {entry.play.coverageTag} · {entry.play.category}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => load(entry.play)}
                          title={`Open ${entry.play.name} in the editor`}
                          className="flex h-6 flex-1 items-center justify-center rounded-md bg-slate-950/70 text-[10px] font-semibold text-slate-200 ring-1 ring-white/10 transition hover:bg-slate-800 hover:text-white active:scale-95"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => removeEntry(entry.id)}
                          aria-label={`Remove ${entry.play.name} from the playbook`}
                          title="Remove from the playbook"
                          className="flex h-6 items-center justify-center rounded-md bg-slate-950/70 px-2 text-[10px] font-semibold text-rose-300 ring-1 ring-white/10 transition hover:bg-rose-500/20 active:scale-95"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))
      )}

      <p className="mt-auto pt-3 text-[10px] leading-snug text-slate-500">
        Saved plays stay in this browser. Use "Save file" to keep a copy as a JSON file.
      </p>

      {printOpen ? <PrintPreview playbook={playbook} onClose={() => setPrintOpen(false)} /> : null}
    </aside>
  );
}
