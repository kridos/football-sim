import {
  PLAY_SCHEMA_VERSION,
  type CoverageTag,
  type PlayCategory,
  type PlayDocument,
  type PlayerTrack,
  type TimelineEvent,
  type Vec2,
} from '../types/play';
import { EXTRA_CONCEPTS, type ExtraConceptId } from './extraConcepts';
import { buildManDefense, type ManCoverageId } from './manCoverages';
import { SAMPLE_PLAY } from './samplePlay';
import { makeEvent, makeTrack, type SegmentInit } from './trackBuilder';

/**
 * Starter play library.
 *
 * Every concept uses the same 11-personnel offense and is paired with zone
 * coverages (Cover 2, Cover 3, Cover 4) and man coverages (Cover 1, Cover 0 and
 * the Double A Blitz). The first four concepts are pass plays (Smash, Flood,
 * Mesh, Four Verticals); extraConcepts.ts adds a quick game, an intermediate
 * concept, runs, play-action, a screen and an RPO, with the depths, aiming
 * points and release windows taken from the playbook research reference. Man
 * coverages come from manCoverages.ts and follow the actual routes of the
 * players they cover. buildStarterPlay(concept, coverage) returns a complete
 * immutable PlayDocument, so the library, the 3D scene and the timeline all
 * use the same schema as the rest of the app.
 */

export type BaseConceptId = 'smash' | 'flood' | 'mesh' | 'four-verticals';
export type StarterConceptId = BaseConceptId | ExtraConceptId;
export type StarterCoverage = 'Cover 2' | 'Cover 3' | 'Cover 4' | ManCoverageId;

export const STARTER_COVERAGES: StarterCoverage[] = [
  'Cover 2',
  'Cover 3',
  'Cover 4',
  'Cover 1',
  'Cover 0',
  'Double A Blitz',
];

/** Short button labels for the library (full coverage names are in titles). */
export const STARTER_COVERAGE_LABELS: Record<StarterCoverage, string> = {
  'Cover 2': 'Cover 2',
  'Cover 3': 'Cover 3',
  'Cover 4': 'Cover 4',
  'Cover 1': 'Cover 1',
  'Cover 0': 'Cover 0',
  'Double A Blitz': 'Dbl A Blitz',
};

/** Coverage tag stored in the play document. The blitz is a man blitz, so it uses the Blitz tag. */
export function coverageTagFor(coverage: StarterCoverage): CoverageTag {
  return coverage === 'Double A Blitz' ? 'Blitz' : coverage;
}

export interface StarterConcept {
  id: StarterConceptId;
  name: string;
  summary: string;
  category: PlayCategory;
  /** Receiver ids in the order the quarterback reads them. On a run, the ball carrier. */
  reads: string[];
  /** Timeline events for one play of this concept (fresh objects every call). */
  events: () => TimelineEvent[];
  /** The 11 offensive tracks for one play of this concept (fresh objects every call). */
  buildOffense: () => PlayerTrack[];
}

export const STARTER_CONCEPTS: StarterConcept[] = [
  {
    id: 'smash',
    name: 'Smash',
    summary: 'Hitch outside and corner from the slot. Good versus Cover 2.',
    category: 'pass',
    reads: SAMPLE_PLAY.reads ?? [],
    events: makeEvents,
    buildOffense: smashOffense,
  },
  {
    id: 'flood',
    name: 'Flood',
    summary: 'Three routes to one side at three depths: flat, crosser, corner.',
    category: 'pass',
    reads: ['wr3', 'te', 'rb', 'wr2', 'wr1'],
    events: makeEvents,
    buildOffense: floodOffense,
  },
  {
    id: 'mesh',
    name: 'Mesh',
    summary: 'Two shallow crossers from opposite sides, with a dig behind them.',
    category: 'pass',
    reads: ['te', 'wr3', 'wr2', 'wr1', 'rb'],
    events: makeEvents,
    buildOffense: meshOffense,
  },
  {
    id: 'four-verticals',
    name: 'Four Verticals',
    summary: 'Four vertical routes stretch the deep coverage.',
    category: 'pass',
    reads: ['te', 'wr3', 'wr1', 'wr2', 'rb'],
    events: makeEvents,
    buildOffense: fourVerticalsOffense,
  },
  ...EXTRA_CONCEPTS.map((concept) => ({
    id: concept.id,
    name: concept.name,
    summary: concept.summary,
    category: concept.category,
    reads: concept.reads,
    events: concept.events,
    buildOffense: concept.offense,
  })),
];

const SNAP_TIME = 2.0;
const DURATION = 6.0;

function makeEvents(): TimelineEvent[] {
  return [
    makeEvent('ev-snap', 'SNAP', 2.0),
    makeEvent('ev-window-start', 'THROW_WINDOW_START', 3.4),
    makeEvent('ev-plant', 'DROP_PLANT', 3.5),
    makeEvent('ev-release', 'PASS_RELEASE', 4.0),
    makeEvent('ev-window-end', 'THROW_WINDOW_END', 4.7),
  ];
}

// ---------------------------------------------------------------------------
// Shared offensive pieces: the same line and the same 5-step QB drop in every
// concept. Built fresh for each document so documents never share objects.
// ---------------------------------------------------------------------------

type LineSpec = [id: string, label: string, number: number, startPos: Vec2, segs: SegmentInit[]];

const OL_SPECS: LineSpec[] = [
  ['lt', 'LT', 72, [3.4, -0.45], [
    { type: 'block', start: 2.0, end: 3.5, at: [[3.7, -1.5], [3.5, -2.0]], easing: 'easeOut' },
    { type: 'block', start: 3.5, end: 4.8, at: [[3.4, -2.1]], easing: 'easeInOut' },
  ]],
  ['lg', 'LG', 65, [1.8, -0.45], [
    { type: 'block', start: 2.0, end: 3.5, at: [[2.1, -1.5], [1.9, -2.0]], easing: 'easeOut' },
    { type: 'block', start: 3.5, end: 4.8, at: [[1.8, -2.1]], easing: 'easeInOut' },
  ]],
  ['c', 'C', 55, [0, -0.45], [
    { type: 'block', start: 2.0, end: 3.5, at: [[0.15, -1.4], [0.05, -1.9]], easing: 'easeOut' },
    { type: 'block', start: 3.5, end: 4.8, at: [[0, -2.0]], easing: 'easeInOut' },
  ]],
  ['rg', 'RG', 68, [-1.8, -0.45], [
    { type: 'block', start: 2.0, end: 3.5, at: [[-2.1, -1.5], [-1.9, -2.0]], easing: 'easeOut' },
    { type: 'block', start: 3.5, end: 4.8, at: [[-1.8, -2.1]], easing: 'easeInOut' },
  ]],
  ['rt', 'RT', 77, [-3.4, -0.45], [
    { type: 'block', start: 2.0, end: 3.5, at: [[-3.7, -1.5], [-3.5, -2.0]], easing: 'easeOut' },
    { type: 'block', start: 3.5, end: 5.0, at: [[-3.4, -2.1]], easing: 'easeInOut' },
  ]],
];

function offensiveLine(): PlayerTrack[] {
  return OL_SPECS.map(([id, label, number, startPos, segs]) =>
    makeTrack(id, label, 'offense', number, startPos, segs),
  );
}

/** 5-step drop (6 yards) from under center, then a small pocket slide. */
function qbDrop(): PlayerTrack {
  return makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
    { type: 'dropback', start: 2.0, end: 3.5, at: [[0, -8.5]], easing: 'easeOut', smooth: false },
    { type: 'dropback', start: 3.5, end: 4.7, at: [[0.35, -8.25]], easing: 'easeInOut', smooth: false },
  ]);
}

// ---------------------------------------------------------------------------
// Coverages: four rushers, three linebackers, two corners, two safeties.
// ---------------------------------------------------------------------------

type DefenderSpec = [id: string, label: string, number: number, startPos: Vec2, segs: SegmentInit[]];

const DL_SPECS: DefenderSpec[] = [
  ['de1', 'DE1', 91, [4.2, 0.9], [
    { type: 'blitz', start: 2.0, end: 3.4, at: [[5.2, 0.2], [6.4, -2.0], [5.6, -5.0], [3.0, -7.6]], easing: 'linear' },
    { type: 'blitz', start: 3.4, end: 4.8, at: [[1.9, -8.5]], easing: 'easeOut' },
  ]],
  ['dt1', 'DT1', 95, [1.6, 1.0], [
    { type: 'blitz', start: 2.0, end: 3.2, at: [[1.8, -0.6], [1.5, -2.8], [1.6, -3.2]], easing: 'linear' },
    { type: 'blitz', start: 3.2, end: 4.6, at: [[1.6, -3.4]], easing: 'easeOut' },
  ]],
  ['dt2', 'DT2', 99, [-1.6, 1.0], [
    { type: 'blitz', start: 2.0, end: 3.2, at: [[-1.8, -0.6], [-1.5, -2.8], [-0.9, -3.2]], easing: 'linear' },
    { type: 'blitz', start: 3.2, end: 4.6, at: [[-0.7, -3.4]], easing: 'easeOut' },
  ]],
  ['de2', 'DE2', 93, [-4.2, 0.9], [
    { type: 'blitz', start: 2.0, end: 3.4, at: [[-5.2, 0.2], [-6.4, -2.0], [-5.4, -5.0], [-2.6, -7.8]], easing: 'linear' },
    { type: 'blitz', start: 3.4, end: 4.9, at: [[-1.9, -8.7]], easing: 'easeOut' },
  ]],
];

/** Cover 3: corners bail to the deep thirds, free safety takes the middle third, strong safety rolls down. */
const COVER_3_SPECS: DefenderSpec[] = [
  ['lb1', 'LB1', 54, [6.6, 4.6], [
    { type: 'zone', start: 2.0, end: 3.6, at: [[7.4, 7.2], [7.0, 10.0]], easing: 'linear' },
    { type: 'zone', start: 3.6, end: 4.9, at: [[6.8, 10.6]], easing: 'easeOut' },
  ]],
  ['lb2', 'LB2', 47, [0.4, 5.2], [
    { type: 'zone', start: 2.0, end: 3.8, at: [[0.6, 8.6], [0.2, 12.0]], easing: 'linear' },
    { type: 'zone', start: 3.8, end: 5.0, at: [[0.0, 12.8]], easing: 'easeOut' },
  ]],
  ['lb3', 'LB3', 52, [-6.6, 4.6], [
    { type: 'zone', start: 2.0, end: 3.6, at: [[-7.4, 7.2], [-7.0, 10.0]], easing: 'linear' },
    { type: 'zone', start: 3.6, end: 4.9, at: [[-6.8, 10.6]], easing: 'easeOut' },
  ]],
  ['cb1', 'CB1', 21, [20.6, 7.6], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[21.6, 14.5], [21.4, 20.5]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 5.2, at: [[21.0, 22.5]], easing: 'easeOut' },
  ]],
  ['cb2', 'CB2', 24, [-20.6, 7.6], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[-21.6, 14.5], [-21.4, 20.5]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 5.2, at: [[-21.0, 22.5]], easing: 'easeOut' },
  ]],
  ['fs', 'FS', 31, [8.6, 15.5], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[2.2, 18.6], [0.6, 21.0]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 4.8, at: [[0.4, 22.0]], easing: 'easeOut' },
  ]],
  ['ss', 'SS', 27, [-8.6, 15.5], [
    { type: 'zone', start: 2.0, end: 3.2, at: [[-10.4, 11.0], [-11.2, 9.4]], easing: 'linear' },
    { type: 'zone', start: 3.2, end: 4.8, at: [[-11.4, 9.0]], easing: 'easeOut' },
  ]],
];

/** Cover 4: corners and safeties sink to four deep quarters, linebackers settle underneath. */
const COVER_4_SPECS: DefenderSpec[] = [
  ['lb1', 'LB1', 54, [6.6, 4.6], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[7.2, 7.2], [7.0, 9.4]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 4.8, at: [[6.8, 10.0]], easing: 'easeOut' },
  ]],
  ['lb2', 'LB2', 47, [0.4, 5.2], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[0.6, 8.4], [0.2, 10.4]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 4.8, at: [[0.0, 11.0]], easing: 'easeOut' },
  ]],
  ['lb3', 'LB3', 52, [-6.6, 4.6], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[-7.2, 7.2], [-7.0, 9.4]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 4.8, at: [[-6.8, 10.0]], easing: 'easeOut' },
  ]],
  ['cb1', 'CB1', 21, [20.6, 7.6], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[22.0, 15.5], [22.6, 21.5]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 5.2, at: [[22.4, 22.8]], easing: 'easeOut' },
  ]],
  ['cb2', 'CB2', 24, [-20.6, 7.6], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[-22.0, 15.5], [-22.6, 21.5]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 5.2, at: [[-22.4, 22.8]], easing: 'easeOut' },
  ]],
  ['fs', 'FS', 31, [8.6, 15.5], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[9.8, 19.5], [11.2, 22.4]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 5.0, at: [[11.6, 23.2]], easing: 'easeOut' },
  ]],
  ['ss', 'SS', 27, [-8.6, 15.5], [
    { type: 'zone', start: 2.0, end: 3.4, at: [[-9.8, 19.5], [-11.2, 22.4]], easing: 'linear' },
    { type: 'zone', start: 3.4, end: 5.0, at: [[-11.6, 23.2]], easing: 'easeOut' },
  ]],
];

function defenseFromSpecs(specs: DefenderSpec[]): PlayerTrack[] {
  return [...DL_SPECS, ...specs].map(([id, label, number, startPos, segs]) =>
    makeTrack(id, label, 'defense', number, startPos, segs),
  );
}

function defenseFor(coverage: StarterCoverage, offense: PlayerTrack[]): PlayerTrack[] {
  if (coverage === 'Cover 2') return SAMPLE_PLAY.defense;
  if (coverage === 'Cover 3') return defenseFromSpecs(COVER_3_SPECS);
  if (coverage === 'Cover 4') return defenseFromSpecs(COVER_4_SPECS);
  return buildManDefense(coverage, offense, SNAP_TIME, DURATION);
}

// ---------------------------------------------------------------------------
// Offensive concepts.
// ---------------------------------------------------------------------------

/** Smash: the Phase 1 sample play. WR3 jets across, then runs the corner from the slot. */
function smashOffense(): PlayerTrack[] {
  return SAMPLE_PLAY.offense;
}

/** Flood (to the right): RB flat, TE drag, WR3 corner, WR2 clear-out vertical, WR1 comeback. */
function floodOffense(): PlayerTrack[] {
  return [
    ...offensiveLine(),
    qbDrop(),
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-3.4, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.9, end: 4.4, at: [[-4.6, -1.6], [-7.2, 1.0], [-9.2, 2.4]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.5, at: [[-10.0, 2.8]], easing: 'easeOut' },
    ]),
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'stem', start: 2.0, end: 2.9, at: [[4.2, 3.6]], easing: 'linear' },
      { type: 'break', start: 2.9, end: 4.6, at: [[0.8, 6.2], [-3.8, 7.6], [-7.2, 8.0]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.6, at: [[-8.2, 8.0]], easing: 'easeOut' },
    ]),
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.9, at: [[20.3, 10.2]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.9, end: 3.5, at: [[20.0, 9.4], [19.8, 9.0]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.5, end: 5.2, at: [[19.6, 8.7]], easing: 'easeOut', smooth: false },
    ]),
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.0, at: [[-20.2, 10.5]], easing: 'linear' },
      { type: 'break', start: 3.0, end: 4.6, at: [[-20.2, 17.0], [-19.8, 21.5], [-19.0, 23.5]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.6, at: [[-18.6, 24.2]], easing: 'easeOut' },
    ]),
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'stem', start: 2.0, end: 2.9, at: [[-11.8, 9.8]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.9, end: 4.2, at: [[-13.6, 11.8], [-17.4, 13.0], [-19.4, 13.2]], easing: 'linear' },
      { type: 'break', start: 4.2, end: 5.5, at: [[-20.4, 13.0]], easing: 'easeOut' },
    ]),
  ];
}

/** Mesh: TE and WR3 shallow crossers, WR1 curl, WR2 dig, RB check-release. */
function meshOffense(): PlayerTrack[] {
  return [
    ...offensiveLine(),
    qbDrop(),
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-3.4, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.9, end: 4.3, at: [[-4.6, -1.6], [-7.4, 0.8], [-9.6, 2.2]], easing: 'linear' },
      { type: 'break', start: 4.3, end: 5.4, at: [[-10.4, 2.4]], easing: 'easeOut' },
    ]),
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'stem', start: 2.0, end: 3.0, at: [[4.0, 4.0]], easing: 'linear' },
      { type: 'break', start: 3.0, end: 4.6, at: [[0.8, 5.4], [-3.0, 5.6], [-6.6, 5.0]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.6, at: [[-7.6, 4.6]], easing: 'easeOut' },
    ]),
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.9, at: [[20.3, 9.8]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.9, end: 3.5, at: [[20.1, 9.0], [19.8, 8.8]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.5, end: 5.2, at: [[19.6, 8.5]], easing: 'easeOut', smooth: false },
    ]),
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.2, at: [[-20.2, 13.8]], easing: 'linear', smooth: false },
      { type: 'break', start: 3.2, end: 4.1, at: [[-17.0, 13.0], [-14.4, 12.6]], easing: 'linear', smooth: false },
      { type: 'break', start: 4.1, end: 5.4, at: [[-13.6, 12.4]], easing: 'easeOut', smooth: false },
    ]),
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'stem', start: 2.0, end: 2.9, at: [[-9.0, 3.6]], easing: 'linear' },
      { type: 'break', start: 2.9, end: 4.6, at: [[-5.0, 4.6], [-0.5, 4.8], [4.0, 4.6], [7.4, 4.2]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.6, at: [[8.4, 4.0]], easing: 'easeOut' },
    ]),
  ];
}

/** Four Verticals: WR1, WR2 (sidelines), TE and WR3 (seams), RB check-release. */
function fourVerticalsOffense(): PlayerTrack[] {
  return [
    ...offensiveLine(),
    qbDrop(),
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-3.2, -3.4]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.9, end: 4.5, at: [[-5.2, -2.2], [-7.8, 0.8], [-9.4, 2.4]], easing: 'linear' },
      { type: 'break', start: 4.5, end: 5.5, at: [[-10.0, 2.8]], easing: 'easeOut' },
    ]),
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'stem', start: 2.0, end: 2.8, at: [[6.0, 6.0]], easing: 'linear' },
      { type: 'break', start: 2.8, end: 4.4, at: [[5.2, 12.0], [4.4, 17.0], [4.2, 21.0]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.6, at: [[4.2, 29.0]], easing: 'linear' },
    ]),
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.4, at: [[20.2, 6.0], [20.3, 9.0], [20.2, 12.0]], easing: 'linear' },
      { type: 'break', start: 3.4, end: 4.6, at: [[19.8, 23.0]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.6, at: [[19.6, 31.5]], easing: 'linear' },
    ]),
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.4, at: [[-20.2, 6.0], [-20.3, 9.0], [-20.2, 12.0]], easing: 'linear' },
      { type: 'break', start: 3.4, end: 4.6, at: [[-19.8, 23.0]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.6, at: [[-19.6, 31.5]], easing: 'linear' },
    ]),
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'stem', start: 2.0, end: 2.8, at: [[-11.0, 6.0]], easing: 'linear' },
      { type: 'break', start: 2.8, end: 4.4, at: [[-10.0, 12.0], [-8.2, 17.0], [-7.4, 21.0]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.6, at: [[-7.2, 29.0]], easing: 'linear' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// Public API.
// ---------------------------------------------------------------------------

/** Stable id for a starter play, e.g. "starter-flood-cover3". */
export function starterPlayId(conceptId: StarterConceptId, coverage: StarterCoverage): string {
  return `starter-${conceptId}-${coverage.toLowerCase().replace(' ', '')}`;
}

/** Build a complete play document for one concept and one coverage. */
export function buildStarterPlay(conceptId: StarterConceptId, coverage: StarterCoverage): PlayDocument {
  const concept = STARTER_CONCEPTS.find((c) => c.id === conceptId);
  if (!concept) throw new Error(`Unknown starter concept: ${conceptId}`);
  const offense = concept.buildOffense();
  return {
    schemaVersion: PLAY_SCHEMA_VERSION,
    id: starterPlayId(conceptId, coverage),
    unit: 'offense',
    name: `${concept.name} — ${coverage}`,
    category: concept.category,
    reads: [...concept.reads],
    snapTime: SNAP_TIME,
    duration: DURATION,
    offense,
    defense: defenseFor(coverage, offense),
    events: concept.events(),
    coverageTag: coverageTagFor(coverage),
  };
}

/** The same matchup saved as a defensive call, so it gets its own place in the playbook. */
export function buildDefenseCall(coverage: StarterCoverage, conceptId: StarterConceptId): PlayDocument {
  const play = buildStarterPlay(conceptId, coverage);
  const concept = STARTER_CONCEPTS.find((c) => c.id === conceptId)!;
  return { ...play, id: `defense-${play.id}`, name: `${coverage} vs ${concept.name}`, unit: 'defense' };
}

/** Put a play against another coverage and keep its offense, including any routes the user edited. */
export function faceCoverage(play: PlayDocument, coverage: StarterCoverage): PlayDocument {
  const starter = play.unit === 'defense' ? null : identifyStarter(play.id);
  const concept = starter && STARTER_CONCEPTS.find((c) => c.id === starter.conceptId);
  // Coverages are written for a snap at SNAP_TIME.
  const shift = play.snapTime - SNAP_TIME;
  const defense = defenseFor(coverage, play.offense).map((track) => ({
    ...track,
    segments: track.segments.map((s) => ({ ...s, startTime: s.startTime + shift, endTime: s.endTime + shift })),
  }));
  return {
    ...play,
    ...(starter && concept && {
      id: starterPlayId(starter.conceptId, coverage),
      name: `${concept.name} — ${coverage}`,
    }),
    defense,
    coverageTag: coverageTagFor(coverage),
  };
}

/**
 * Which starter play a document came from, based on its id. Returns null for
 * imported or duplicated plays. The Phase 1 sample play counts as Smash vs Cover 2.
 */
export function identifyStarter(
  playId: string,
): { conceptId: StarterConceptId; coverage: StarterCoverage } | null {
  if (playId === SAMPLE_PLAY.id) return { conceptId: 'smash', coverage: 'Cover 2' };
  for (const concept of STARTER_CONCEPTS) {
    for (const coverage of STARTER_COVERAGES) {
      const id = starterPlayId(concept.id, coverage);
      if (playId === id || playId === `defense-${id}`) return { conceptId: concept.id, coverage };
    }
  }
  return null;
}
