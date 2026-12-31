import { useRef } from 'react';
import { downloadPlayJson, parsePlayJson } from '../data/playIO';
import { usePlaybookStore } from '../store/playbookStore';
import { usePlayStore } from '../store/playStore';

const BUTTON_BASE =
  'flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold ring-1 transition active:scale-95';
const BUTTON_IDLE = 'bg-slate-900 text-slate-300 ring-white/10 hover:bg-slate-800 hover:text-white';
const BUTTON_ACTIVE = 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/40';

/**
 * Header tools for the play editor: open the starter library, toggle on-field
 * route editing, flip left/right, duplicate, import JSON, export JSON.
 */
export function PlayToolbar() {
  const play = usePlayStore((state) => state.play);
  const libraryOpen = usePlayStore((state) => state.libraryOpen);
  const editMode = usePlayStore((state) => state.editMode);
  const toggleLibrary = usePlayStore((state) => state.toggleLibrary);
  const showRoutes = usePlayStore((state) => state.showRoutes);
  const toggleRoutes = usePlayStore((state) => state.toggleRoutes);
  const toggleEditMode = usePlayStore((state) => state.toggleEditMode);
  const flipPlay = usePlayStore((state) => state.flipPlay);
  const duplicatePlay = usePlayStore((state) => state.duplicatePlay);
  const setPlay = usePlayStore((state) => state.setPlay);
  const setNotice = usePlayStore((state) => state.setNotice);
  const addToPlaybook = usePlaybookStore((state) => state.addPlay);
  const screen = usePlayStore((state) => state.screen);
  const fileRef = useRef<HTMLInputElement>(null);

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const result = parsePlayJson(text);
      if (result.ok) {
        setPlay(result.play);
        setNotice('ok', `Loaded "${result.play.name}".`);
      } else {
        setNotice('error', `Import failed: ${result.error}`);
      }
    } catch {
      setNotice('error', 'Import failed: the file could not be read.');
    }
  };

  const exportPlay = () => {
    const fileName = downloadPlayJson(play);
    setNotice('ok', `Exported ${fileName}.`);
  };

  const saveToPlaybook = () => {
    const action = addToPlaybook(play);
    setNotice(
      'ok',
      action === 'added' ? `Added "${play.name}" to the playbook.` : `Updated "${play.name}" in the playbook.`,
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Play tools">
      <button
        type="button"
        onClick={toggleLibrary}
        aria-pressed={libraryOpen && screen === 'studio'}
        title="Open the starter play library"
        className={`${BUTTON_BASE} ${libraryOpen ? BUTTON_ACTIVE : BUTTON_IDLE}`}
      >
        Library
      </button>
      <button
        type="button"
        onClick={toggleEditMode}
        aria-pressed={editMode && screen === 'studio'}
        title="Show route handles on the field"
        className={`${BUTTON_BASE} ${editMode ? BUTTON_ACTIVE : BUTTON_IDLE}`}
      >
        Edit routes
      </button>
      {screen === 'studio' ? (
        <button
          type="button"
          onClick={toggleRoutes}
          aria-pressed={showRoutes}
          title="Show every player's route as a dashed line on the field"
          className={`${BUTTON_BASE} ${showRoutes ? BUTTON_ACTIVE : BUTTON_IDLE}`}
        >
          Show routes
        </button>
      ) : null}
      <button
        type="button"
        onClick={flipPlay}
        title="Mirror the play left to right"
        className={`${BUTTON_BASE} ${BUTTON_IDLE}`}
      >
        Flip L/R
      </button>
      <button
        type="button"
        onClick={duplicatePlay}
        title="Make a copy of this play"
        className={`${BUTTON_BASE} ${BUTTON_IDLE}`}
      >
        Duplicate
      </button>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        title="Import a play from a JSON file"
        className={`${BUTTON_BASE} ${BUTTON_IDLE}`}
      >
        Import
      </button>
      <button
        type="button"
        onClick={exportPlay}
        title="Download this play as a JSON file"
        className={`${BUTTON_BASE} ${BUTTON_IDLE}`}
      >
        Export
      </button>
      <button
        type="button"
        onClick={saveToPlaybook}
        title="Save this play in your playbook (Playbook screen)"
        className={`${BUTTON_BASE} bg-amber-400/10 text-amber-300 ring-amber-400/30 hover:bg-amber-400/20`}
      >
        Add to playbook
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        aria-label="Import play JSON"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Reset so picking the same file again still fires onChange.
          event.target.value = '';
          void importFile(file);
        }}
      />
    </div>
  );
}
