import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { loadPlayFromStorage } from '../data/playIO';
import { goodAgainst } from '../data/guide';
import { redrawManTracks } from '../data/manCoverages';
import { withRead } from '../data/reads';
import { SAMPLE_PLAY } from '../data/samplePlay';
import { duplicatePlay as duplicatePlayDoc, flipPlayHorizontal, updateWaypointInPlay } from '../sim/routeOps';
import { updateSegmentTimesInPlay, type SegmentTimes } from '../sim/timelineOps';
import { clamp } from '../sim/units';
import type { PlayDocument, PlayUnit, Vec2 } from '../types/play';
import { playbackClock } from './playbackClock';

/** Top-level screens: 3D studio editor, 2D playbook editor, interactive game. */
export type AppScreen = 'studio' | 'playbook' | 'learn' | 'game';

export type PlaybackSpeed = 0.25 | 0.5 | 1;
export const PLAYBACK_SPEEDS: PlaybackSpeed[] = [0.25, 0.5, 1];

/** Timeline zoom limits in pixels per second of play time. */
export const MIN_TIMELINE_ZOOM = 50;
export const MAX_TIMELINE_ZOOM = 320;
export const DEFAULT_TIMELINE_ZOOM = 150;

export interface SelectedSegment {
  playerId: string;
  segmentId: string;
}

/** Short message shown as a toast (import / export results). */
export interface StoreNotice {
  id: number;
  kind: 'ok' | 'error';
  text: string;
}

interface PlayStoreState {
  /** The play document currently loaded in the editor / viewer. */
  play: PlayDocument;
  screen: AppScreen;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  loop: boolean;
  selectedPlayerId: string | null;
  /** Timeline drawer UI state (not per-frame). */
  timelineZoom: number;
  snapEnabled: boolean;
  drawerOpen: boolean;
  selectedSegment: SelectedSegment | null;
  /** Starter play library panel. Exclusive with editMode. */
  libraryOpen: boolean;
  /** Dashed route lines on the Studio field. */
  showRoutes: boolean;
  toggleRoutes: () => void;
  /** On-field route editor: shows waypoint handles for editingPlayerId. */
  editMode: boolean;
  editingPlayerId: string | null;
  notice: StoreNotice | null;
  /** Switch screens. Pauses playback and closes studio panels. */
  setScreen: (screen: AppScreen) => void;
  setPlay: (play: PlayDocument) => void;
  setPlaying: (isPlaying: boolean) => void;
  togglePlay: () => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  setLoop: (loop: boolean) => void;
  /** Jump the playhead to a time in seconds. */
  seek: (time: number) => void;
  restart: () => void;
  selectPlayer: (id: string | null) => void;
  setTimelineZoom: (zoom: number) => void;
  toggleSnap: () => void;
  toggleDrawer: () => void;
  selectSegment: (selection: SelectedSegment | null) => void;
  /** Retime one segment. Creates a new play document; the playhead stays where it is. */
  updateSegmentTimes: (playerId: string, segmentId: string, times: SegmentTimes) => void;
  /** Move one waypoint to a field position. Creates a new play document. */
  updateWaypoint: (playerId: string, segmentId: string, waypointIndex: number, point: Vec2) => void;
  /** Move the play to another playbook section. */
  setUnit: (unit: PlayUnit) => void;
  /** Place a receiver in the read order (0 = first), or null to take them out. */
  setRead: (playerId: string, place: number | null) => void;
  /** What the play is good against, or your own notes. */
  setNote: (key: 'goodAgainst' | 'notes', text: string) => void;
  toggleLibrary: () => void;
  closeLibrary: () => void;
  toggleEditMode: () => void;
  closeEditMode: () => void;
  setEditingPlayer: (playerId: string | null) => void;
  flipPlay: () => void;
  duplicatePlay: () => void;
  setNotice: (kind: StoreNotice['kind'], text: string) => void;
  clearNotice: (id: number) => void;
}

/**
 * Playhead time is deliberately NOT stored here: it changes every frame during
 * playback. It lives in playbackClock, and the 3D loop reads it directly.
 */
export const usePlayStore = create<PlayStoreState>((set, get) => ({
  play: loadPlayFromStorage() ?? SAMPLE_PLAY,
  screen: 'studio',
  isPlaying: true,
  speed: 1,
  loop: true,
  selectedPlayerId: null,
  timelineZoom: DEFAULT_TIMELINE_ZOOM,
  snapEnabled: true,
  drawerOpen: false,
  selectedSegment: null,
  libraryOpen: false,
  showRoutes: true,
  editMode: false,
  editingPlayerId: null,
  notice: null,

  setScreen: (screen) => {
    const state = get();
    if (state.screen === screen) return;
    if (state.isPlaying) get().setPlaying(false);
    set({ screen, libraryOpen: false, editMode: false, editingPlayerId: null, selectedSegment: null });
  },

  setPlay: (play) => {
    playbackClock.setTime(0, true);
    set({ play, isPlaying: false, selectedPlayerId: null, selectedSegment: null, editingPlayerId: null });
  },

  setPlaying: (isPlaying) => {
    if (isPlaying) {
      const { play } = get();
      // Starting from the end replays from the top.
      if (playbackClock.getTime() >= play.duration - 1e-4) playbackClock.setTime(0, true);
    }
    set({ isPlaying });
  },

  togglePlay: () => get().setPlaying(!get().isPlaying),

  setSpeed: (speed) => set({ speed }),

  setLoop: (loop) => set({ loop }),

  seek: (time) => {
    const { duration } = get().play;
    playbackClock.setTime(Math.min(Math.max(time, 0), Math.max(duration, 0)), true);
  },

  restart: () => playbackClock.setTime(0, true),

  selectPlayer: (selectedPlayerId) => set({ selectedPlayerId }),

  setTimelineZoom: (zoom) =>
    set({ timelineZoom: Math.round(clamp(zoom, MIN_TIMELINE_ZOOM, MAX_TIMELINE_ZOOM)) }),

  toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),

  toggleDrawer: () => set((state) => ({ drawerOpen: !state.drawerOpen })),

  selectSegment: (selection) =>
    set((state) => ({
      selectedSegment: selection,
      // Picking a timeline block also selects that player in the route / playbook editor.
      editingPlayerId: selection ? selection.playerId : state.editingPlayerId,
    })),

  updateSegmentTimes: (playerId, segmentId, times) =>
    set((state) => {
      const play = updateSegmentTimesInPlay(state.play, playerId, segmentId, times);
      return play === state.play ? state : { play: redrawManTracks(play) };
    }),

  updateWaypoint: (playerId, segmentId, waypointIndex, point) =>
    set((state) => {
      const play = updateWaypointInPlay(state.play, playerId, segmentId, waypointIndex, point);
      return play === state.play ? state : { play: redrawManTracks(play) };
    }),

  setUnit: (unit) => set((state) => ({ play: { ...state.play, unit } })),

  setRead: (playerId, place) => set((state) => ({ play: withRead(state.play, playerId, place) })),

  setNote: (key, text) => set((state) => ({ play: { ...state.play, [key]: text } })),

  toggleRoutes: () => set((state) => ({ showRoutes: !state.showRoutes })),

  toggleLibrary: () =>
    set((state) => ({
      libraryOpen: !state.libraryOpen,
      editMode: false,
      editingPlayerId: null,
      selectedSegment: state.libraryOpen ? state.selectedSegment : null,
    })),

  closeLibrary: () => set({ libraryOpen: false }),

  toggleEditMode: () =>
    set((state) => {
      const editMode = !state.editMode;
      return {
        screen: 'studio' as const,
        editMode,
        libraryOpen: false,
        editingPlayerId: editMode ? state.editingPlayerId : null,
        selectedSegment: editMode ? state.selectedSegment : null,
      };
    }),

  closeEditMode: () => set({ editMode: false, editingPlayerId: null, selectedSegment: null }),

  setEditingPlayer: (editingPlayerId) => set({ editingPlayerId, selectedSegment: null }),

  flipPlay: () => set((state) => ({ play: flipPlayHorizontal(state.play) })),

  duplicatePlay: () =>
    set((state) => ({
      // The copy gets a new id, so the guide no longer knows it: keep its description.
      play: { ...duplicatePlayDoc(state.play), goodAgainst: goodAgainst(state.play) },
      selectedSegment: null,
    })),

  setNotice: (kind, text) =>
    set((state) => ({ notice: { id: (state.notice?.id ?? 0) + 1, kind, text } })),

  clearNotice: (id) =>
    set((state) => (state.notice?.id === id ? { notice: null } : state)),
}));

/** Subscribe to the playhead time. Re-renders at most ~12 times per second while playing. */
export function usePlaybackTime(): number {
  return useSyncExternalStore(playbackClock.subscribe, playbackClock.getTime, playbackClock.getTime);
}
