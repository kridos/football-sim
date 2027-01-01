import { useRef } from 'react';
import { downloadPlayJson, parsePlayJson } from '../data/playIO';
import {
  STARTER_CONCEPTS,
  STARTER_COVERAGES,
  buildDefenseCall,
  faceCoverage,
  identifyStarter,
  type StarterConceptId,
  type StarterCoverage,
} from '../data/starterPlays';
import { usePlaybookStore } from '../store/playbookStore';
import { usePlayStore } from '../store/playStore';
import { playTitle, playUnit } from '../types/play';
import { QUIET, SECONDARY, SELECT } from './controls';

const MENU_ITEM = 'block w-full rounded px-3 py-2 text-left text-sm font-medium text-plum-100 hover:bg-plum-700 hover:text-white';

/** What the open play faces. Changing it keeps any route edits on an offense play. */
function Opponent() {
  const play = usePlayStore((state) => state.play);
  const setPlay = usePlayStore((state) => state.setPlay);
  const unit = playUnit(play);
  const starter = identifyStarter(play.id);
  if (unit === 'special') return null;
  if (unit === 'defense') {
    if (!starter) return null;
    return (
      <label className="flex items-center gap-2 text-sm text-plum-300">
        against
        <select
          className={SELECT}
          value={starter.conceptId}
          onChange={(event) => setPlay(buildDefenseCall(starter.coverage, event.target.value as StarterConceptId))}
        >
          {STARTER_CONCEPTS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const known = STARTER_COVERAGES.some((c) => c === play.coverageTag);
  return (
    <label className="flex items-center gap-2 text-sm text-plum-300">
      against
      <select
        className={SELECT}
        value={play.coverageTag}
        onChange={(event) => setPlay(faceCoverage(play, event.target.value as StarterCoverage))}
      >
        {known ? null : <option>{play.coverageTag}</option>}
        {STARTER_COVERAGES.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </label>
  );
}

/** The bar for the open play: which play, against what, then the tools to change and keep it. */
export function PlayToolbar() {
  const play = usePlayStore((state) => state.play);
  const screen = usePlayStore((state) => state.screen);
  const libraryOpen = usePlayStore((state) => state.libraryOpen);
  const editMode = usePlayStore((state) => state.editMode);
  const showRoutes = usePlayStore((state) => state.showRoutes);
  const toggleLibrary = usePlayStore((state) => state.toggleLibrary);
  const toggleRoutes = usePlayStore((state) => state.toggleRoutes);
  const toggleEditMode = usePlayStore((state) => state.toggleEditMode);
  const flipPlay = usePlayStore((state) => state.flipPlay);
  const duplicatePlay = usePlayStore((state) => state.duplicatePlay);
  const setPlay = usePlayStore((state) => state.setPlay);
  const setNotice = usePlayStore((state) => state.setNotice);
  const addToPlaybook = usePlaybookStore((state) => state.addPlay);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const result = parsePlayJson(await file.text());
      if (result.ok) {
        setPlay(result.play);
        setNotice('ok', `Opened "${result.play.name}".`);
      } else {
        setNotice('error', `That file could not be opened: ${result.error}`);
      }
    } catch {
      setNotice('error', 'That file could not be read. Choose a play saved from this site.');
    }
  };

  const saveToPlaybook = () => {
    const action = addToPlaybook(play);
    setNotice('ok', action === 'added' ? `Saved "${play.name}" to your playbook.` : `Updated "${play.name}" in your playbook.`);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-plum-900 px-4 py-2" role="toolbar" aria-label="Play tools">
      <h1 className="text-2xl font-bold leading-none text-white">{playTitle(play)}</h1>
      {/* A playbook page is about your own team. */}
      {screen === 'playbook' ? null : <Opponent />}
      <button type="button" onClick={toggleLibrary} aria-expanded={libraryOpen} className={SECONDARY}>
        Choose a play
      </button>

      <div className="ml-auto flex flex-wrap items-center gap-1">
        {screen === 'studio' ? (
          <label className={`${QUIET} cursor-pointer gap-2`}>
            <input type="checkbox" checked={showRoutes} onChange={toggleRoutes} className="h-4 w-4 accent-gold-400" />
            Show routes
          </label>
        ) : null}
        {screen === 'studio' ? (
          <>
        <button type="button" onClick={toggleEditMode} aria-pressed={editMode} className={editMode ? SECONDARY : QUIET}>
          {editMode ? 'Done editing' : 'Edit routes'}
        </button>
        <button type="button" onClick={saveToPlaybook} className={QUIET}>
          Save to playbook
        </button>
          </>
        ) : null}
        <details
          ref={menuRef}
          className="relative"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.open = false;
          }}
        >
          <summary className={`${QUIET} list-none`}>More</summary>
          <div
            className="absolute right-0 top-11 z-40 w-56 rounded-md bg-plum-800 p-1 shadow-2xl"
            // Safari does not focus buttons on click, which would close the menu before the click lands.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (menuRef.current) menuRef.current.open = false;
            }}
          >
            <button type="button" className={MENU_ITEM} onClick={flipPlay}>
              Flip left and right
            </button>
            <button type="button" className={MENU_ITEM} onClick={duplicatePlay}>
              Make a copy
            </button>
            <button type="button" className={MENU_ITEM} onClick={() => setNotice('ok', `Downloaded ${downloadPlayJson(play)}.`)}>
              Download play file
            </button>
            <button type="button" className={MENU_ITEM} onClick={() => fileRef.current?.click()}>
              Open play file
            </button>
          </div>
        </details>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        aria-label="Open play file"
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
