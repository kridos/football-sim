import { create } from 'zustand';
import {
  addPlayEntry,
  loadPlaybookFromStorage,
  removePlayEntry,
  renamePlaybook,
  savePlaybookToStorage,
  type PlaybookDocument,
} from '../data/playbookIO';
import type { PlayDocument } from '../types/play';

interface PlaybookStoreState {
  /** Saved plays. Persisted to this browser on every change. */
  playbook: PlaybookDocument;
  /** Add the current play, or update the saved copy if it is already in the playbook. */
  addPlay: (play: PlayDocument) => 'added' | 'updated';
  removeEntry: (entryId: string) => void;
  rename: (name: string) => void;
  /** Replace the whole playbook (import). */
  replace: (playbook: PlaybookDocument) => void;
}

function persist(playbook: PlaybookDocument): PlaybookDocument {
  savePlaybookToStorage(playbook);
  return playbook;
}

export const usePlaybookStore = create<PlaybookStoreState>((set, get) => ({
  playbook: loadPlaybookFromStorage(),

  addPlay: (play) => {
    const { playbook, action } = addPlayEntry(get().playbook, play);
    set({ playbook: persist(playbook) });
    return action;
  },

  removeEntry: (entryId) => {
    const next = removePlayEntry(get().playbook, entryId);
    if (next !== get().playbook) set({ playbook: persist(next) });
  },

  rename: (name) => {
    const next = renamePlaybook(get().playbook, name);
    if (next !== get().playbook) set({ playbook: persist(next) });
  },

  replace: (playbook) => set({ playbook: persist(playbook) }),
}));
