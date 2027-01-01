import type { EventType, PlayCategory, PlayerTrack, TimelineEvent } from '../types/play';
import { makeEvent, makeTrack, type SegmentInit } from './trackBuilder';

/**
 * Additional starter concepts taken from the playbook research reference:
 * quick game (Stick), intermediate (Dagger), runs (Inside Zone, Power, Jet
 * Sweep, Speed Option), play-action (Bootleg), screen (HB Slip Screen) and RPO (Glance).
 *
 * Every concept uses the same 11-personnel offense as the four pass concepts
 * in starterPlays.ts, so the library can pair each concept with every zone
 * and man coverage. Depths, aiming points and release windows are the coaching defaults from
 * the reference (yards, LOS = 0, +X = offense left, +Z = downfield).
 *
 * Timings are local to a play that snaps at t = 2.0 s and ends at t = 6.0 s.
 */

export type ExtraConceptId =
  | 'stick'
  | 'dagger'
  | 'inside-zone'
  | 'power'
  | 'jet-sweep'
  | 'bootleg'
  | 'hb-screen'
  | 'glance-rpo'
  | 'speed-option';

export interface ExtraConcept {
  id: ExtraConceptId;
  name: string;
  summary: string;
  category: PlayCategory;
  reads: string[];
  events: () => TimelineEvent[];
  offense: () => PlayerTrack[];
}

// ---------------------------------------------------------------------------
// Event sets. A run play only has the snap; pass-family plays carry the throw
// window, dropback plant and release so the timeline and game mode can use them.
// ---------------------------------------------------------------------------

type EventSpec = [EventType, number];

function eventsFrom(specs: EventSpec[]): TimelineEvent[] {
  return specs.map(([type, time]) =>
    makeEvent(`ev-${type.toLowerCase().replace(/_/g, '-')}`, type, time),
  );
}

/** 5-step drop: plant at 3.5, release 4.0, window 3.4-4.7. */
const FIVE_STEP: EventSpec[] = [
  ['SNAP', 2.0],
  ['THROW_WINDOW_START', 3.4],
  ['DROP_PLANT', 3.5],
  ['PASS_RELEASE', 4.0],
  ['THROW_WINDOW_END', 4.7],
];

/** Quick game: 3-step drop, plant 2.9, release 3.25, window 2.85-3.8. */
const QUICK: EventSpec[] = [
  ['SNAP', 2.0],
  ['THROW_WINDOW_START', 2.85],
  ['DROP_PLANT', 2.9],
  ['PASS_RELEASE', 3.25],
  ['THROW_WINDOW_END', 3.8],
];

/** Play-action boot: the QB rolls out, so the window opens later (release 4.2). */
const BOOT: EventSpec[] = [
  ['SNAP', 2.0],
  ['DROP_PLANT', 3.6],
  ['THROW_WINDOW_START', 3.8],
  ['PASS_RELEASE', 4.2],
  ['THROW_WINDOW_END', 5.0],
];

/** Screen: the line invites the rush for 0.9 s, then the back catches it at 3.45. */
const SCREEN: EventSpec[] = [
  ['SNAP', 2.0],
  ['DROP_PLANT', 2.9],
  ['THROW_WINDOW_START', 3.1],
  ['PASS_RELEASE', 3.45],
  ['THROW_WINDOW_END', 4.2],
];

/** RPO: the QB rides the back for 0.5 s, reads the conflict defender, throws at 3.1. */
const RPO: EventSpec[] = [
  ['SNAP', 2.0],
  ['THROW_WINDOW_START', 2.9],
  ['PASS_RELEASE', 3.1],
  ['THROW_WINDOW_END', 3.5],
];

/** Run: snap only. */
const RUN: EventSpec[] = [['SNAP', 2.0]];

// ---------------------------------------------------------------------------
// Shared pieces.
// ---------------------------------------------------------------------------

/** Offensive line alignment: [id, label, number, x]. */
const OL_POS: [string, string, number, number][] = [
  ['lt', 'LT', 72, 3.4],
  ['lg', 'LG', 65, 1.8],
  ['c', 'C', 55, 0],
  ['rg', 'RG', 68, -1.8],
  ['rt', 'RT', 77, -3.4],
];

/** Pass protection: kick-slide set, then anchor. */
function passProtection(setEnd = 3.5, anchorEnd = 4.8): PlayerTrack[] {
  return OL_POS.map(([id, label, number, x]) =>
    makeTrack(id, label, 'offense', number, [x, -0.45], [
      { type: 'block', start: 2.0, end: setEnd, at: [[x * 1.06, -1.5], [x * 1.02, -2.0]], easing: 'easeOut' },
      { type: 'block', start: setEnd, end: anchorEnd, at: [[x, -2.05]], easing: 'easeInOut' },
    ]),
  );
}

/** 5-step drop (6 yards) from under center, then a small pocket slide. */
function drop5(): PlayerTrack {
  return makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
    { type: 'dropback', start: 2.0, end: 3.5, at: [[0, -8.5]], easing: 'easeOut', smooth: false },
    { type: 'dropback', start: 3.5, end: 4.7, at: [[0.35, -8.25]], easing: 'easeInOut', smooth: false },
  ]);
}

/** 3-step drop (3 yards) from under center, then a step up into the pocket. */
function drop3(): PlayerTrack {
  return makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
    { type: 'dropback', start: 2.0, end: 2.75, at: [[0, -5.5]], easing: 'easeOut', smooth: false },
    { type: 'dropback', start: 2.75, end: 4.2, at: [[0.15, -5.25]], easing: 'easeInOut', smooth: false },
  ]);
}

/** Zone-reach steps for the whole line to the right (-X) side: inside zone. */
function insideZoneLine(end = 5.4): PlayerTrack[] {
  return [
    makeTrack('lt', 'LT', 'offense', 72, [3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[2.9, 0.8], [2.3, 1.6]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.2, at: [[1.4, 3.0], [0.9, 4.2]], easing: 'linear' },
      { type: 'block', start: 4.2, end, at: [[0.6, 5.0]], easing: 'easeOut' },
    ]),
    makeTrack('lg', 'LG', 'offense', 65, [1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[1.2, 0.9], [0.5, 1.7]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.2, at: [[-0.6, 3.2], [-1.0, 4.6]], easing: 'linear' },
      { type: 'block', start: 4.2, end, at: [[-1.2, 5.4]], easing: 'easeOut' },
    ]),
    makeTrack('c', 'C', 'offense', 55, [0, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-0.6, 0.8], [-1.1, 1.5]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[-2.0, 2.8], [-2.5, 4.2]], easing: 'linear' },
      { type: 'block', start: 4.2, end, at: [[-2.8, 5.0]], easing: 'easeOut' },
    ]),
    makeTrack('rg', 'RG', 'offense', 68, [-1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-2.4, 0.9], [-3.0, 1.6]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[-4.0, 2.8], [-4.4, 4.0]], easing: 'linear' },
      { type: 'block', start: 4.2, end, at: [[-4.7, 4.8]], easing: 'easeOut' },
    ]),
    makeTrack('rt', 'RT', 'offense', 77, [-3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-4.0, 0.8], [-4.6, 1.5]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[-5.8, 2.8], [-6.4, 4.0]], easing: 'linear' },
      { type: 'block', start: 4.2, end, at: [[-6.8, 4.8]], easing: 'easeOut' },
    ]),
  ];
}

/** Inside-zone track for the back: press the right A-gap, then one cut downhill. */
function insideZoneRun(): PlayerTrack {
  return makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
    { type: 'break', start: 2.0, end: 2.6, at: [[-2.6, -3.4], [-2.2, -2.0]], easing: 'linear' },
    { type: 'break', start: 2.6, end: 3.6, at: [[-1.6, 0.0], [-1.2, 2.2]], easing: 'linear' },
    { type: 'break', start: 3.6, end: 4.6, at: [[-1.0, 4.4], [-1.2, 6.2]], easing: 'linear' },
    { type: 'break', start: 4.6, end: 5.8, at: [[-1.4, 9.0]], easing: 'easeOut' },
  ]);
}

/** Stalk blocks for the three receivers (used by run and screen plays). */
function stalkBlocks(segsFor: (x: number) => SegmentInit[][]): PlayerTrack[] {
  const out = (id: string, number: number, x: number, z: number): PlayerTrack =>
    makeTrack(id, 'WR' + id.slice(2), 'offense', number, [x, z], segsFor(x).flat() as SegmentInit[]);
  return [out('wr1', 88, 20.0, -0.8), out('wr2', 11, -20.0, -0.8), out('wr3', 17, -11.5, -0.9)];
}

// ---------------------------------------------------------------------------
// 1. Stick — quick game. #1 clears out, #2 runs the 5-6 yard stick out, RB swings.
// ---------------------------------------------------------------------------

function stickOffense(): PlayerTrack[] {
  return [
    ...passProtection(2.9, 4.6),
    drop3(),
    // RB: chip, then swing to the right flat.
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.55, at: [[-3.6, -3.3]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.6, end: 3.6, at: [[-5.6, -1.9], [-9.0, 0.0], [-12.4, 1.2]], easing: 'linear' },
      { type: 'break', start: 3.6, end: 4.9, at: [[-15.6, 1.7]], easing: 'easeOut' },
    ]),
    // TE stays in to block: six-man protection for the quick throw.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.9, at: [[5.9, -1.4], [5.6, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.2, at: [[5.4, -2.0]], easing: 'easeInOut' },
    ]),
    // WR1 (#1, left): go route to clear the corner.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.1, at: [[20.4, 12.0]], easing: 'linear' },
      { type: 'break', start: 3.1, end: 4.5, at: [[20.6, 23.0]], easing: 'linear' },
      { type: 'break', start: 4.5, end: 5.6, at: [[20.4, 28.0]], easing: 'easeOut' },
    ]),
    // WR3 (#2, right slot): stick — 5-6 yard stem, snap out toward the sideline.
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'stem', start: 2.0, end: 2.95, at: [[-11.4, 5.9]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.95, end: 3.5, at: [[-12.4, 6.1], [-13.6, 5.9]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.5, end: 5.0, at: [[-14.2, 5.7]], easing: 'easeOut', smooth: false },
    ]),
    // WR2: backside hitch at 5-6 yards.
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.8, at: [[-20.3, 5.6]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.8, end: 3.3, at: [[-20.0, 4.9], [-19.7, 4.6]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.3, end: 4.8, at: [[-19.5, 4.4]], easing: 'easeOut', smooth: false },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// 2. Dagger — #2 runs a vertical seam to clear the safety, #1 digs in behind him.
// ---------------------------------------------------------------------------

function daggerOffense(): PlayerTrack[] {
  return [
    ...passProtection(3.5, 4.8),
    drop5(),
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-3.4, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.9, end: 4.5, at: [[-4.4, -1.8], [-7.4, 0.6], [-9.8, 2.0]], easing: 'linear' },
      { type: 'break', start: 4.5, end: 5.6, at: [[-10.6, 2.2]], easing: 'easeOut' },
    ]),
    // TE: block, then check-release to the left flat.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.7, at: [[5.9, -1.3], [5.6, -1.8]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.8, end: 4.2, at: [[7.6, 1.0], [10.4, 3.6], [12.6, 5.2]], easing: 'linear' },
      { type: 'break', start: 4.2, end: 5.4, at: [[13.4, 5.6]], easing: 'easeOut' },
    ]),
    // WR1 (left outside): curl at 10 yards.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.1, at: [[20.3, 10.4]], easing: 'linear', smooth: false },
      { type: 'break', start: 3.1, end: 3.7, at: [[20.0, 9.6], [19.6, 9.2]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.7, end: 5.1, at: [[19.2, 8.9]], easing: 'easeOut', smooth: false },
    ]),
    // WR2 (right outside): 12-yard dig across the middle.
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.2, at: [[-20.4, 12.8]], easing: 'linear', smooth: false },
      { type: 'break', start: 3.2, end: 4.2, at: [[-16.0, 12.7], [-12.0, 12.5], [-9.6, 12.3]], easing: 'linear', smooth: false },
      { type: 'break', start: 4.2, end: 5.4, at: [[-8.4, 12.2]], easing: 'easeOut', smooth: false },
    ]),
    // WR3 (right slot): seam vertical past 20 yards.
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'stem', start: 2.0, end: 3.1, at: [[-11.2, 12.0]], easing: 'linear' },
      { type: 'break', start: 3.1, end: 4.4, at: [[-10.6, 21.0]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.6, at: [[-10.2, 27.5]], easing: 'easeOut' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// 3. Inside Zone — the line reaches right, the back presses the A-gap and cuts.
// ---------------------------------------------------------------------------

function insideZoneOffense(): PlayerTrack[] {
  return [
    ...insideZoneLine(5.4),
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.4, at: [[-1.7, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 2.4, end: 3.1, at: [[-0.6, -3.9]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 3.1, end: 4.4, at: [[1.6, -4.6], [3.2, -4.4]], easing: 'easeInOut' },
      { type: 'dropback', start: 4.4, end: 5.6, at: [[4.0, -4.2]], easing: 'easeOut' },
    ]),
    insideZoneRun(),
    // TE: backside cut-off block.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.9, at: [[5.0, 0.5], [4.5, 0.9]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.6, at: [[4.1, 1.1]], easing: 'easeOut' },
    ]),
    ...stalkBlocks((x) => {
      const side = x > 0 ? 1 : -1;
      return [
        [
          { type: 'block', start: 2.0, end: 2.9, at: [[x - side * 0.3, 0.6]], easing: 'easeOut', smooth: false },
          { type: 'block', start: 2.9, end: 4.4, at: [[x - side * 0.7, 1.6]], easing: 'easeInOut', smooth: false },
        ],
      ];
    }),
  ];
}

// ---------------------------------------------------------------------------
// 4. Power — down blocks to the left (+X), backside guard pulls and wraps, RB
// hits the C-gap behind him. TE kicks out the end.
// ---------------------------------------------------------------------------

function powerOffense(): PlayerTrack[] {
  return [
    // Playside down blocks (left).
    makeTrack('lt', 'LT', 'offense', 72, [3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[2.9, 0.8], [2.2, 1.1]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[1.6, 1.2]], easing: 'easeOut' },
    ]),
    makeTrack('lg', 'LG', 'offense', 65, [1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[1.2, 0.8], [0.4, 1.1]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[-0.1, 1.2]], easing: 'easeOut' },
    ]),
    makeTrack('c', 'C', 'offense', 55, [0, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-0.6, 0.8], [-1.2, 1.1]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[-1.6, 1.2]], easing: 'easeOut' },
    ]),
    // Backside guard pulls flat behind the line, then wraps up to the playside linebacker.
    makeTrack('rg', 'RG', 'offense', 68, [-1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.6, at: [[-2.0, -1.4]], easing: 'easeOut', smooth: false },
      { type: 'block', start: 2.6, end: 3.5, at: [[-0.6, -1.6], [1.6, -1.0]], easing: 'linear' },
      { type: 'block', start: 3.5, end: 4.4, at: [[3.6, 0.6], [5.0, 1.8]], easing: 'linear' },
      { type: 'block', start: 4.4, end: 5.4, at: [[6.0, 2.8]], easing: 'easeOut' },
    ]),
    // Backside tackle cuts off pursuit.
    makeTrack('rt', 'RT', 'offense', 77, [-3.4, -0.45], [
      { type: 'block', start: 2.0, end: 3.0, at: [[-3.8, 0.8], [-3.6, 1.4]], easing: 'linear' },
      { type: 'block', start: 3.0, end: 4.6, at: [[-3.2, 1.8]], easing: 'easeOut' },
    ]),
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.6, at: [[-1.9, -3.0]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 2.6, end: 3.0, at: [[-1.0, -3.8]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 3.0, end: 4.4, at: [[0.2, -4.0]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 4.4, end: 5.5, at: [[-1.4, -4.2]], easing: 'easeOut', smooth: false },
    ]),
    // RB: deep downhill step, tracks behind the puller, hits the left C-gap.
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'break', start: 2.0, end: 2.6, at: [[-3.2, -4.2], [-2.8, -3.2]], easing: 'linear' },
      { type: 'break', start: 2.6, end: 3.4, at: [[-0.8, -1.6], [1.8, -0.4]], easing: 'linear' },
      { type: 'break', start: 3.4, end: 4.4, at: [[4.0, 1.2], [5.4, 2.8]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.6, at: [[6.2, 5.4]], easing: 'easeOut' },
    ]),
    // TE kicks out the end.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.9, at: [[5.1, 0.4], [4.7, 0.9]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[4.4, 1.1]], easing: 'easeOut' },
    ]),
    // Receivers stalk block on the perimeter.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'block', start: 2.0, end: 2.9, at: [[20.3, 0.4]], easing: 'easeOut', smooth: false },
      { type: 'block', start: 2.9, end: 4.4, at: [[20.0, 1.2]], easing: 'easeInOut', smooth: false },
    ]),
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-19.6, 0.6]], easing: 'easeOut', smooth: false },
      { type: 'block', start: 2.9, end: 4.4, at: [[-19.3, 1.4]], easing: 'easeInOut', smooth: false },
    ]),
    // Slot receiver cuts off the backside linebacker.
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'block', start: 2.0, end: 3.0, at: [[-11.0, 1.4], [-10.6, 2.6]], easing: 'linear' },
      { type: 'block', start: 3.0, end: 4.6, at: [[-10.2, 3.8]], easing: 'easeOut' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// 5. Jet Sweep — WR2 sprints across in pre-snap motion, takes the handoff at full
// speed and turns the corner to the left (+X) behind reach blocks.
// ---------------------------------------------------------------------------

function jetSweepOffense(): PlayerTrack[] {
  return [
    // The line reaches left, away from the backfield flow.
    makeTrack('lt', 'LT', 'offense', 72, [3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[4.0, 0.8], [4.6, 1.6]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[5.2, 3.0]], easing: 'linear' },
      { type: 'block', start: 4.2, end: 5.4, at: [[5.4, 4.4]], easing: 'easeOut' },
    ]),
    makeTrack('lg', 'LG', 'offense', 65, [1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[2.4, 0.8], [3.0, 1.5]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[3.4, 3.2]], easing: 'linear' },
      { type: 'block', start: 4.2, end: 5.4, at: [[3.4, 4.6]], easing: 'easeOut' },
    ]),
    makeTrack('c', 'C', 'offense', 55, [0, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[0.6, 0.8], [1.0, 1.5]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[1.2, 2.8]], easing: 'linear' },
      { type: 'block', start: 4.2, end: 5.4, at: [[1.0, 4.2]], easing: 'easeOut' },
    ]),
    makeTrack('rg', 'RG', 'offense', 68, [-1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-1.2, 0.8], [-0.6, 1.4]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[0.0, 2.6]], easing: 'linear' },
      { type: 'block', start: 4.2, end: 5.4, at: [[0.2, 4.0]], easing: 'easeOut' },
    ]),
    makeTrack('rt', 'RT', 'offense', 77, [-3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-2.8, 0.8], [-2.2, 1.4]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[-1.6, 2.4]], easing: 'linear' },
      { type: 'block', start: 4.2, end: 5.4, at: [[-1.4, 3.8]], easing: 'easeOut' },
    ]),
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.8, at: [[6.2, 0.6], [6.4, 1.4]], easing: 'linear' },
      { type: 'block', start: 2.8, end: 4.2, at: [[6.2, 2.6]], easing: 'linear' },
      { type: 'block', start: 4.2, end: 5.4, at: [[6.0, 4.0]], easing: 'easeOut' },
    ]),
    // QB opens to the jet man, hands off, then hides the ball on the inside fake.
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.35, at: [[-0.9, -2.9]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 2.35, end: 3.0, at: [[0, -3.6]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 3.0, end: 4.5, at: [[0.4, -4.4]], easing: 'easeInOut', smooth: false },
    ]),
    // RB fakes the inside zone to the right.
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'break', start: 2.0, end: 2.6, at: [[-3.4, -3.2], [-4.2, -1.6]], easing: 'linear' },
      { type: 'break', start: 2.6, end: 4.2, at: [[-5.6, 0.8], [-6.2, 2.4]], easing: 'linear' },
      { type: 'break', start: 4.2, end: 5.4, at: [[-6.4, 3.6]], easing: 'easeOut' },
    ]),
    // WR2: full-speed jet motion (parallel to the LOS), handoff, then the corner.
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'motion', start: 0.3, end: 1.95, at: [[-15.0, -1.6], [-9.0, -2.2], [-4.0, -2.5], [-1.4, -2.5]], easing: 'easeInOut' },
      { type: 'break', start: 2.0, end: 2.5, at: [[2.6, -2.3]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.5, end: 3.4, at: [[7.0, -1.4], [11.4, 0.4]], easing: 'linear' },
      { type: 'break', start: 3.4, end: 4.8, at: [[14.6, 3.0], [16.4, 6.4]], easing: 'linear' },
      { type: 'break', start: 4.8, end: 5.9, at: [[17.2, 9.6]], easing: 'easeOut' },
    ]),
    // WR1 cracks inside on the playside corner.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'block', start: 2.0, end: 3.0, at: [[19.2, 0.8], [18.6, 1.4]], easing: 'linear' },
      { type: 'block', start: 3.0, end: 4.6, at: [[18.4, 2.0]], easing: 'easeOut' },
    ]),
    // WR3 cuts off the backside pursuit.
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'block', start: 2.0, end: 3.2, at: [[-11.0, 1.0], [-10.4, 2.0]], easing: 'linear' },
      { type: 'block', start: 3.2, end: 4.6, at: [[-10.0, 2.8]], easing: 'easeOut' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// 6. Bootleg — play-action inside zone to the right, QB rolls left (+X) with a
// three-level flood: TE flat, WR3 crosser, WR1 go.
// ---------------------------------------------------------------------------

function bootlegOffense(): PlayerTrack[] {
  return [
    ...insideZoneLine(4.4),
    // QB: ride the back, reverse out, sprint to the left edge, set to throw.
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.5, at: [[-0.4, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 2.5, end: 3.3, at: [[1.6, -4.2], [4.6, -4.0]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 3.3, end: 4.2, at: [[8.0, -3.2], [10.0, -2.4]], easing: 'linear', smooth: false },
      { type: 'dropback', start: 4.2, end: 5.2, at: [[11.0, -1.8]], easing: 'easeOut', smooth: false },
    ]),
    // RB: inside zone fake to the right.
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'break', start: 2.0, end: 2.6, at: [[-3.4, -3.4], [-4.2, -2.0]], easing: 'linear' },
      { type: 'break', start: 2.6, end: 3.8, at: [[-5.4, -0.2], [-6.2, 1.2]], easing: 'linear' },
      { type: 'break', start: 3.8, end: 5.0, at: [[-6.6, 2.2]], easing: 'easeOut' },
    ]),
    // TE: set, then release to the left flat under the crosser.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.5, at: [[5.8, -1.4]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.6, end: 4.0, at: [[8.0, 1.0], [11.0, 3.0], [13.6, 4.2]], easing: 'linear' },
      { type: 'break', start: 4.0, end: 5.4, at: [[15.4, 4.8]], easing: 'easeOut' },
    ]),
    // WR1: go route to clear the deep coverage.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.2, at: [[20.4, 13.0]], easing: 'linear' },
      { type: 'break', start: 3.2, end: 4.6, at: [[20.8, 24.0]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.8, at: [[20.6, 28.5]], easing: 'easeOut' },
    ]),
    // WR3: backside crosser at the intermediate level (10-14 yards).
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'stem', start: 2.0, end: 3.0, at: [[-10.2, 5.0], [-6.6, 8.6]], easing: 'linear' },
      { type: 'break', start: 3.0, end: 4.4, at: [[-1.0, 11.5], [5.0, 13.5]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.6, at: [[8.8, 14.4]], easing: 'easeOut' },
    ]),
    // WR2: deep over from the backside.
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 3.2, at: [[-20.3, 7.0], [-20.4, 11.5]], easing: 'linear' },
      { type: 'break', start: 3.2, end: 4.8, at: [[-18.0, 18.5], [-14.0, 25.0]], easing: 'linear' },
      { type: 'break', start: 4.8, end: 5.8, at: [[-12.0, 29.0]], easing: 'easeOut' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// 7. HB Slip Screen — the line shows pass for 0.9 s, then releases right in a
// convoy for the back, who chips and slips out behind the line.
// ---------------------------------------------------------------------------

function hbScreenOffense(): PlayerTrack[] {
  return [
    // LT: set, then peel to the inside alley.
    makeTrack('lt', 'LT', 'offense', 72, [3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[3.6, -1.5], [3.5, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.1, at: [[2.6, 0.8], [0.8, 2.0]], easing: 'linear' },
      { type: 'block', start: 4.1, end: 5.2, at: [[0.0, 3.0]], easing: 'easeOut' },
    ]),
    makeTrack('lg', 'LG', 'offense', 65, [1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[1.9, -1.5], [1.8, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.1, at: [[0.6, 1.1], [-1.2, 2.8]], easing: 'linear' },
      { type: 'block', start: 4.1, end: 5.2, at: [[-2.0, 4.4]], easing: 'easeOut' },
    ]),
    // Center: sets, then takes the middle alley linebacker.
    makeTrack('c', 'C', 'offense', 55, [0, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[0.05, -1.4], [0, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.1, at: [[-2.0, 1.6], [-4.0, 3.2]], easing: 'linear' },
      { type: 'block', start: 4.1, end: 5.2, at: [[-5.0, 5.0]], easing: 'easeOut' },
    ]),
    // RG: sets, then kicks out the edge.
    makeTrack('rg', 'RG', 'offense', 68, [-1.8, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-1.9, -1.5], [-1.8, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.1, at: [[-2.8, 1.2], [-4.6, 2.6]], easing: 'linear' },
      { type: 'block', start: 4.1, end: 5.2, at: [[-6.0, 3.6]], easing: 'easeOut' },
    ]),
    makeTrack('rt', 'RT', 'offense', 77, [-3.4, -0.45], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-3.6, -1.5], [-3.5, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.1, at: [[-4.2, 0.9], [-5.8, 2.2]], easing: 'linear' },
      { type: 'block', start: 4.1, end: 5.2, at: [[-7.0, 3.0]], easing: 'easeOut' },
    ]),
    // QB: quick set, drift, soft throw to the back.
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.7, at: [[0.1, -5.6], [0.2, -5.9]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 2.8, end: 3.35, at: [[0.4, -6.2], [0.8, -6.4]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 3.35, end: 4.6, at: [[1.2, -6.6]], easing: 'easeOut', smooth: false },
    ]),
    // RB: chip the edge, slip outside the tackle, catch behind the line, follow the convoy.
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.5, at: [[-3.8, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.5, end: 3.3, at: [[-6.0, -3.2], [-8.2, -2.4]], easing: 'linear' },
      { type: 'break', start: 3.3, end: 4.6, at: [[-9.0, -0.6], [-9.2, 1.4]], easing: 'linear' },
      { type: 'break', start: 4.6, end: 5.8, at: [[-9.0, 4.0]], easing: 'easeOut' },
    ]),
    // TE: sets, then seals the inside pursuit.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.9, at: [[5.7, -1.5], [5.6, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.0, at: [[3.0, 1.0], [0.4, 2.6]], easing: 'linear' },
      { type: 'block', start: 4.0, end: 5.2, at: [[-0.6, 3.6]], easing: 'easeOut' },
    ]),
    // Receivers block down on the perimeter defenders.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'block', start: 2.0, end: 2.9, at: [[20.3, 0.4], [20.2, 1.2]], easing: 'easeOut' },
      { type: 'block', start: 2.9, end: 4.6, at: [[20.0, 1.6]], easing: 'easeInOut' },
    ]),
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-19.4, 0.8], [-18.8, 1.6]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[-18.2, 2.4]], easing: 'easeOut' },
    ]),
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-11.4, 0.8], [-11.8, 1.6]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[-12.4, 2.6]], easing: 'easeOut' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// 8. Glance RPO — inside zone to the right with a glance route from #1 behind
// the linebackers. The QB rides the back, reads the conflict defender, and
// pulls the ball to throw at 3.1 s.
// ---------------------------------------------------------------------------

function glanceRpoOffense(): PlayerTrack[] {
  return [
    ...insideZoneLine(5.4),
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.4, at: [[-1.7, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 2.4, end: 3.1, at: [[-0.4, -3.9]], easing: 'easeInOut', smooth: false },
      { type: 'dropback', start: 3.1, end: 4.2, at: [[0.2, -4.2]], easing: 'easeInOut', smooth: false },
    ]),
    insideZoneRun(),
    // TE: backside cut-off block.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.9, at: [[5.0, 0.5], [4.5, 0.9]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.6, at: [[4.1, 1.1]], easing: 'easeOut' },
    ]),
    // WR1 (left outside): backside hitch at 5-6 yards.
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.8, at: [[20.2, 5.6]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.8, end: 3.2, at: [[19.9, 5.0], [19.7, 4.8]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.2, end: 4.8, at: [[19.5, 4.6]], easing: 'easeOut', smooth: false },
    ]),
    // WR2 (#1 right): 3-5 yard glance / slant inside, away from the rushing end.
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.5, at: [[-19.4, 3.2]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.5, end: 3.2, at: [[-16.0, 4.4], [-12.4, 5.4]], easing: 'linear', smooth: false },
      { type: 'break', start: 3.2, end: 4.4, at: [[-10.8, 5.8]], easing: 'easeOut', smooth: false },
    ]),
    // WR3 (right slot): block the overhang defender.
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'block', start: 2.0, end: 2.9, at: [[-11.2, 0.8], [-10.6, 1.6]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.4, at: [[-10.2, 2.2]], easing: 'easeOut' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// Registry.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 9. Speed Option — the line reaches right and leaves the end alone. The QB runs
// at him and pitches to the back, who stays 4-5 yards outside and behind.
// ---------------------------------------------------------------------------

function speedOptionOffense(): PlayerTrack[] {
  return [
    ...insideZoneLine(5.4),
    makeTrack('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 2.5, at: [[-1.4, -2.7]], easing: 'easeIn', smooth: false },
      { type: 'dropback', start: 2.5, end: 3.2, at: [[-3.8, -2.2], [-5.8, -1.7]], easing: 'linear' },
      { type: 'dropback', start: 3.2, end: 4.4, at: [[-6.8, -1.2]], easing: 'easeOut' },
    ]),
    makeTrack('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'break', start: 2.0, end: 3.2, at: [[-6.0, -5.4], [-10.4, -5.0]], easing: 'linear' },
      { type: 'break', start: 3.2, end: 4.4, at: [[-14.6, -3.0], [-16.4, 3.4]], easing: 'linear' },
      { type: 'break', start: 4.4, end: 5.8, at: [[-16.8, 12.0]], easing: 'linear' },
    ]),
    // TE: backside cut-off block.
    makeTrack('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'block', start: 2.0, end: 2.9, at: [[5.0, 0.5], [4.5, 0.9]], easing: 'linear' },
      { type: 'block', start: 2.9, end: 4.6, at: [[4.1, 1.1]], easing: 'easeOut' },
    ]),
    makeTrack('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'block', start: 2.0, end: 3.4, at: [[19.4, 5.0]], easing: 'easeOut' },
    ]),
    // The two playside receivers block the corner and the overhang defender.
    makeTrack('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'block', start: 2.0, end: 3.4, at: [[-20.4, 6.6]], easing: 'easeOut' },
      { type: 'block', start: 3.4, end: 5.6, at: [[-21.4, 9.0]], easing: 'easeOut' },
    ]),
    makeTrack('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'block', start: 2.0, end: 3.2, at: [[-10.8, 4.6]], easing: 'easeOut' },
      { type: 'block', start: 3.2, end: 5.4, at: [[-11.6, 6.4]], easing: 'easeOut' },
    ]),
  ];
}

export const EXTRA_CONCEPTS: ExtraConcept[] = [
  {
    id: 'stick',
    name: 'Stick',
    summary: 'Quick game: #1 clears out, slot snaps out at 5-6 yd, back swings to the flat. 3-step drop.',
    category: 'pass',
    reads: ['wr3', 'rb', 'wr2', 'wr1'],
    events: () => eventsFrom(QUICK),
    offense: stickOffense,
  },
  {
    id: 'dagger',
    name: 'Dagger',
    summary: 'Slot runs a seam to clear the safety; outside receiver digs in behind him at 12 yd.',
    category: 'pass',
    reads: ['wr2', 'wr3', 'wr1', 'rb', 'te'],
    events: () => eventsFrom(FIVE_STEP),
    offense: daggerOffense,
  },
  {
    id: 'inside-zone',
    name: 'Inside Zone',
    summary: 'The line reaches right and climbs; the back presses the A-gap and makes one cut.',
    category: 'run',
    reads: ['rb'],
    events: () => eventsFrom(RUN),
    offense: insideZoneOffense,
  },
  {
    id: 'power',
    name: 'Power',
    summary: 'Down blocks left, backside guard pulls and wraps to the linebacker; the back hits the C-gap.',
    category: 'run',
    reads: ['rb'],
    events: () => eventsFrom(RUN),
    offense: powerOffense,
  },
  {
    id: 'jet-sweep',
    name: 'Jet Sweep',
    summary: 'Slot sprints across in pre-snap motion, takes the handoff at full speed and turns the corner.',
    category: 'run',
    reads: ['wr2'],
    events: () => eventsFrom(RUN),
    offense: jetSweepOffense,
  },
  {
    id: 'bootleg',
    name: 'Bootleg',
    summary: 'Play-action inside zone, then the QB rolls out with a three-level flood: flat, crosser, go.',
    category: 'play-action',
    reads: ['te', 'wr3', 'wr1', 'wr2'],
    events: () => eventsFrom(BOOT),
    offense: bootlegOffense,
  },
  {
    id: 'hb-screen',
    name: 'HB Slip Screen',
    summary: 'The line sets, then releases right in a convoy for the back, who chips and slips out.',
    category: 'screen',
    reads: ['rb'],
    events: () => eventsFrom(SCREEN),
    offense: hbScreenOffense,
  },
  {
    id: 'glance-rpo',
    name: 'Glance RPO',
    summary: 'Inside zone with a glance route from #1. The QB rides the back, reads the defender, throws.',
    category: 'rpo',
    reads: ['wr2', 'wr1'],
    events: () => eventsFrom(RPO),
    offense: glanceRpoOffense,
  },
  {
    id: 'speed-option',
    name: 'Speed Option',
    summary: 'The QB attacks the unblocked end and keeps the ball or pitches it to the back outside.',
    category: 'run',
    reads: ['rb'],
    events: () => eventsFrom(RUN),
    offense: speedOptionOffense,
  },
];
