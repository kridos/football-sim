import { useRef, useState } from 'react';
import { goodAgainst } from '../data/guide';
import { MAX_NOTE } from '../data/playIO';
import { downloadPlaybookJson, groupByUnit, parsePlaybookJson, type PlaybookDocument } from '../data/playbookIO';
import { usePlaybookStore } from '../store/playbookStore';
import { usePlayStore } from '../store/playStore';
import { playTitle, playUnit, type PlayDocument } from '../types/play';
import { PrintPreview } from './PrintPreview';
import { ReadsEditor } from './ReadsEditor';
import { UnitTabs } from './UnitTabs';

const BUTTON =
  'flex h-9 items-center justify-center rounded-lg px-2.5 text-[13px] font-semibold ring-1 ring-white/10 transition active:scale-95';
const BUTTON_IDLE = `${BUTTON} bg-plum-900 text-plum-300 hover:bg-plum-800 hover:text-white`;

/** Tells two copies of the same play apart: who it was set up against. */
const opponentNote = (play: PlayDocument): string =>
  playUnit(play) === 'special' ? 'Kicking play' : `Practiced against ${playUnit(play) === 'defense' ? play.name.split(' vs ')[1] ?? 'the offense' : play.coverageTag}`;

const NOTE =
  'mt-1 block field-sizing-content min-h-20 w-full resize-y rounded-md bg-plum-900 px-2.5 py-2 text-[13px] leading-snug text-plum-50 ring-1 ring-white/10 placeholder:text-plum-400';

/**
 * Playbook sidebar: name the playbook, add the current play, load or remove
 * saved plays, import / save the playbook as a JSON file, and print it.
 */
export function PlaybookPanel() {
  const play = usePlayStore((state) => state.play);
  const setPlay = usePlayStore((state) => state.setPlay);
  const setUnit = usePlayStore((state) => state.setUnit);
  const setNote = usePlayStore((state) => state.setNote);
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
      className="tl-scroll flex w-[300px] shrink-0 flex-col overflow-y-auto border-r border-plum-800 bg-plum-950/85 p-3"
    >
      <h2 className="text-2xl font-bold leading-none text-white">Playbook</h2>
      <p className="mt-0.5 text-[13px] leading-snug text-plum-400">
        Save your plays here. Print them or save the playbook as a file.
      </p>

      <label className="mt-3 block">
        <span className="text-xs font-bold text-plum-500">Playbook name</span>
        <input
          type="text"
          aria-label="Playbook name"
          value={playbook.name}
          maxLength={60}
          onChange={(event) => rename(event.target.value)}
          onBlur={(event) => {
            if (event.target.value.trim() === '') rename('Huskies Playbook');
          }}
          className="mt-1 h-8 w-full rounded-lg bg-plum-900 px-2.5 text-xs font-semibold text-plum-100 ring-1 ring-white/10 outline-none focus:ring-gold-400/50"
        />
      </label>

      <div className="mt-3">
        <div className="mb-1 text-[13px] text-plum-400">Save this play under</div>
        <UnitTabs value={playUnit(play)} onChange={setUnit} label="Save this play under" />
      </div>

      <ReadsEditor />

      <label className="mt-3 block text-[13px] text-plum-400">
        Good against
        <textarea
          value={goodAgainst(play)}
          maxLength={MAX_NOTE}
          onChange={(event) => setNote('goodAgainst', event.target.value)}
          placeholder={playUnit(play) === 'defense' ? 'Which plays does this stop?' : 'Which defenses does this beat?'}
          className={NOTE}
        />
      </label>
      <label className="mt-3 block text-[13px] text-plum-400">
        Notes
        <textarea
          value={play.notes ?? ''}
          maxLength={MAX_NOTE}
          onChange={(event) => setNote('notes', event.target.value)}
          placeholder="Reminders, when to call it, who to watch"
          className={NOTE}
        />
      </label>

      <button
        type="button"
        onClick={addCurrent}
        title={saved ? 'This play is already saved: save again to update it' : 'Save the current play in the playbook'}
        className="mt-3 flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-md bg-gold-400 px-3 text-sm font-semibold text-plum-950 transition hover:bg-gold-300 active:scale-95"
      >
        {saved ? 'Update saved play' : 'Save to playbook'}
      </button>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button type="button" onClick={saveFile} title="Download the playbook as a JSON file" className={BUTTON_IDLE}>
          Download
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} title="Load a playbook from a JSON file" className={BUTTON_IDLE}>
          Open file
        </button>
        <button
          type="button"
          onClick={() => setPrintOpen(true)}
          title="Preview and print the playbook, or save it as a PDF"
          className={`${BUTTON} bg-plum-900 text-plum-300 hover:bg-plum-800 hover:text-white`}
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
        <span className="text-xs font-bold text-plum-500">Saved plays</span>
        <span className="text-xs tabular-nums text-plum-400">{playbook.entries.length}</span>
      </div>

      {playbook.entries.length === 0 ? (
        <p className="mt-2 rounded-lg border border-dashed border-plum-700 p-3 text-[13px] leading-snug text-plum-400">
          No saved plays yet. Pick a play, edit it here, then press "Save to playbook".
        </p>
      ) : (
        groupByUnit(playbook.entries).map((group) => (
          <section key={group.id} className="mt-3" data-unit={group.id}>
            <h3 className="flex justify-between text-[13px] font-semibold text-plum-300">
              {group.label}
              <span className="tabular-nums text-plum-500">{group.entries.length}</span>
            </h3>
            {group.entries.length === 0 ? (
              <p className="mt-1 text-[13px] text-plum-500">Nothing saved here yet.</p>
            ) : (
              <ul className="mt-1 space-y-1.5" aria-label={`Saved plays: ${group.label}`}>
                {group.entries.map((entry, index) => {
                  const isCurrent = entry.id === play.id;
                  return (
                    <li
                      key={entry.id}
                      data-play-id={entry.id}
                      className={`rounded-lg border p-2 ${
                        isCurrent ? 'border-gold-400/50 bg-gold-400/[0.06]' : 'border-plum-800 bg-plum-900/60'
                      }`}
                    >
                      <div className="flex items-start gap-1.5">
                        <span className="mt-0.5 w-4 shrink-0 text-xs font-bold tabular-nums text-plum-500">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-plum-100" title={entry.play.name}>
                            {playTitle(entry.play)}
                          </div>
                          <div className="text-xs text-plum-400">
                            {opponentNote(entry.play)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => load(entry.play)}
                          title={`Open ${entry.play.name} in the editor`}
                          className="flex h-8 flex-1 items-center justify-center rounded-md bg-plum-950/70 text-xs font-semibold text-plum-200 ring-1 ring-white/10 transition hover:bg-plum-800 hover:text-white active:scale-95"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => removeEntry(entry.id)}
                          aria-label={`Remove ${entry.play.name} from the playbook`}
                          title="Remove from the playbook"
                          className="flex h-8 items-center justify-center rounded-md bg-plum-950/70 px-2 text-xs font-semibold text-rose-300 ring-1 ring-white/10 transition hover:bg-rose-500/20 active:scale-95"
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

      <p className="mt-auto pt-3 text-xs leading-snug text-plum-500">
        Saved plays stay in this browser. Use "Download" to keep a copy as a JSON file.
      </p>

      {printOpen ? <PrintPreview playbook={playbook} onClose={() => setPrintOpen(false)} /> : null}
    </aside>
  );
}
