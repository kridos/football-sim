import { PLAY_SCHEMA_VERSION, type PlayDocument } from '../types/play';
import { makeTrack as track } from './trackBuilder';

export { DEFENSE_COLOR, OFFENSE_COLOR } from './trackBuilder';

/**
 * Phase 1 sample play: "Smash – Cover 2".
 *
 * Offense (Washington Huskies, purple jerseys, drives toward +Z): 5-step drop from under center, WR3 jets across
 * the formation before the snap, then runs a corner route from the left slot
 * while WR1 hitches underneath, TE runs a seam, WR2 runs a post from the right
 * and the RB check-releases to the right flat.
 *
 * Defense (Huskies gold jerseys): Cover 2 with the corners squatting, safeties in the deep
 * halves and three linebackers in hook/curl drops. Linemen rush the passer.
 *
 * Timeline: 0.0-2.0 pre-snap (motion), 2.0 SNAP, 6.0 END.
 */
export const SAMPLE_PLAY: PlayDocument = {
  schemaVersion: PLAY_SCHEMA_VERSION,
  id: 'sample-smash-cover2',
  name: 'Smash — Cover 2',
  category: 'pass',
  snapTime: 2.0,
  duration: 6.0,
  coverageTag: 'Cover 2',
  reads: ['wr3', 'wr1', 'te', 'wr2', 'rb'],
  events: [
    { id: 'ev-snap', time: 2.0, type: 'SNAP' },
    { id: 'ev-window-start', time: 3.4, type: 'THROW_WINDOW_START' },
    { id: 'ev-plant', time: 3.5, type: 'DROP_PLANT' },
    { id: 'ev-release', time: 4.0, type: 'PASS_RELEASE' },
    { id: 'ev-window-end', time: 4.7, type: 'THROW_WINDOW_END' },
  ],
  offense: [
    // ---- Quarterback: 5-step drop (6 yards) from under center, then a small pocket slide.
    // LOS is z = 0 and the back line of the offense's own end zone is z = -10, so the
    // QB starts at -2.5 and plants at -8.5, still in front of the end line.
    track('qb', 'QB', 'offense', 12, [0, -2.5], [
      { type: 'dropback', start: 2.0, end: 3.5, at: [[0, -8.5]], easing: 'easeOut', smooth: false },
      { type: 'dropback', start: 3.5, end: 4.7, at: [[0.35, -8.25]], easing: 'easeInOut', smooth: false },
    ]),

    // ---- Running back: offset behind the QB, steps up to block, then check-releases to the right flat.
    track('rb', 'RB', 'offense', 22, [-2.8, -5.0], [
      { type: 'block', start: 2.0, end: 2.8, at: [[-3.4, -3.2]], easing: 'easeOut', smooth: false },
      { type: 'break', start: 2.9, end: 4.5, at: [[-4.4, -1.8], [-7.4, 0.6], [-9.8, 2.0]], easing: 'linear' },
      { type: 'break', start: 4.5, end: 5.6, at: [[-10.6, 2.2]], easing: 'easeOut' },
    ]),

    // ---- Offensive line: pass sets, then anchors.
    track('lt', 'LT', 'offense', 72, [3.4, -0.45], [
      { type: 'block', start: 2.0, end: 3.5, at: [[3.7, -1.5], [3.5, -2.0]], easing: 'easeOut' },
      { type: 'block', start: 3.5, end: 4.8, at: [[3.4, -2.1]], easing: 'easeInOut' },
    ]),
    track('lg', 'LG', 'offense', 65, [1.8, -0.45], [
      { type: 'block', start: 2.0, end: 3.5, at: [[2.1, -1.5], [1.9, -2.0]], easing: 'easeOut' },
      { type: 'block', start: 3.5, end: 4.8, at: [[1.8, -2.1]], easing: 'easeInOut' },
    ]),
    track('c', 'C', 'offense', 55, [0, -0.45], [
      { type: 'block', start: 2.0, end: 3.5, at: [[0.15, -1.4], [0.05, -1.9]], easing: 'easeOut' },
      { type: 'block', start: 3.5, end: 4.8, at: [[0, -2.0]], easing: 'easeInOut' },
    ]),
    track('rg', 'RG', 'offense', 68, [-1.8, -0.45], [
      { type: 'block', start: 2.0, end: 3.5, at: [[-2.1, -1.5], [-1.9, -2.0]], easing: 'easeOut' },
      { type: 'block', start: 3.5, end: 4.8, at: [[-1.8, -2.1]], easing: 'easeInOut' },
    ]),
    track('rt', 'RT', 'offense', 77, [-3.4, -0.45], [
      { type: 'block', start: 2.0, end: 3.5, at: [[-3.7, -1.5], [-3.5, -2.0]], easing: 'easeOut' },
      { type: 'block', start: 3.5, end: 5.0, at: [[-3.4, -2.1]], easing: 'easeInOut' },
    ]),

    // ---- Tight end: vertical seam from the left wing.
    track('te', 'TE', 'offense', 85, [5.6, -0.6], [
      { type: 'stem', start: 2.0, end: 3.9, at: [[6.0, 6.0], [6.1, 11.0], [5.8, 14.0]], easing: 'linear' },
      { type: 'break', start: 3.9, end: 5.2, at: [[5.3, 15.2]], easing: 'easeOut' },
    ]),

    // ---- WR1 (left outside): 6-yard hitch / settle vs off coverage.
    track('wr1', 'WR1', 'offense', 88, [20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.9, at: [[20.3, 6.8]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.9, end: 3.45, at: [[20.0, 6.0]], easing: 'easeInOut', smooth: false },
      { type: 'break', start: 3.45, end: 5.2, at: [[19.6, 5.6]], easing: 'easeOut', smooth: false },
    ]),

    // ---- WR2 (right outside): vertical stem then a deep post.
    track('wr2', 'WR2', 'offense', 11, [-20.0, -0.8], [
      { type: 'stem', start: 2.0, end: 2.8, at: [[-19.6, 7.2]], easing: 'linear' },
      { type: 'break', start: 2.8, end: 4.2, at: [[-18.0, 10.5], [-14.5, 15.5], [-12.4, 17.4]], easing: 'linear' },
      { type: 'break', start: 4.2, end: 5.5, at: [[-11.6, 18.4]], easing: 'easeOut' },
    ]),

    // ---- WR3 (right slot): jet motion across the formation, then corner route from the left slot.
    track('wr3', 'WR3', 'offense', 17, [-11.5, -0.9], [
      { type: 'motion', start: 0.4, end: 1.8, at: [[-6.0, -1.8], [0.5, -1.9], [6.2, -1.6], [10.2, -0.8]], easing: 'easeInOut' },
      { type: 'stem', start: 2.0, end: 2.8, at: [[10.8, 5.6]], easing: 'linear' },
      { type: 'break', start: 2.8, end: 4.1, at: [[12.2, 8.6], [15.2, 11.2], [17.2, 12.2]], easing: 'linear' },
      { type: 'break', start: 4.1, end: 5.4, at: [[18.0, 12.5]], easing: 'easeOut' },
    ]),
  ],
  defense: [
    // ---- Defensive line: four-man rush with wide arcs.
    track('de1', 'DE1', 'defense', 91, [4.2, 0.9], [
      { type: 'blitz', start: 2.0, end: 3.4, at: [[5.2, 0.2], [6.4, -2.0], [5.6, -5.0], [3.0, -7.6]], easing: 'linear' },
      { type: 'blitz', start: 3.4, end: 4.8, at: [[1.9, -8.5]], easing: 'easeOut' },
    ]),
    track('dt1', 'DT1', 'defense', 95, [1.6, 1.0], [
      { type: 'blitz', start: 2.0, end: 3.2, at: [[1.8, -0.6], [1.5, -2.8], [1.6, -3.2]], easing: 'linear' },
      { type: 'blitz', start: 3.2, end: 4.6, at: [[1.6, -3.4]], easing: 'easeOut' },
    ]),
    track('dt2', 'DT2', 'defense', 99, [-1.6, 1.0], [
      { type: 'blitz', start: 2.0, end: 3.2, at: [[-1.8, -0.6], [-1.5, -2.8], [-0.9, -3.2]], easing: 'linear' },
      { type: 'blitz', start: 3.2, end: 4.6, at: [[-0.7, -3.4]], easing: 'easeOut' },
    ]),
    track('de2', 'DE2', 'defense', 93, [-4.2, 0.9], [
      { type: 'blitz', start: 2.0, end: 3.4, at: [[-5.2, 0.2], [-6.4, -2.0], [-5.4, -5.0], [-2.6, -7.8]], easing: 'linear' },
      { type: 'blitz', start: 3.4, end: 4.9, at: [[-1.9, -8.7]], easing: 'easeOut' },
    ]),

    // ---- Linebackers: Cover 2 hook / curl drops.
    track('lb1', 'LB1', 'defense', 54, [6.6, 4.6], [
      { type: 'zone', start: 2.0, end: 3.6, at: [[7.6, 7.0], [7.4, 10.2]], easing: 'linear' },
      { type: 'zone', start: 3.6, end: 4.9, at: [[6.6, 10.8]], easing: 'easeOut' },
    ]),
    track('lb2', 'LB2', 'defense', 47, [0.4, 5.2], [
      { type: 'zone', start: 2.0, end: 3.8, at: [[0.6, 8.4], [0.2, 11.4]], easing: 'linear' },
      { type: 'zone', start: 3.8, end: 5.0, at: [[0.0, 12.0]], easing: 'easeOut' },
    ]),
    track('lb3', 'LB3', 'defense', 52, [-6.6, 4.6], [
      { type: 'zone', start: 2.0, end: 3.6, at: [[-7.4, 7.0], [-7.0, 9.8]], easing: 'linear' },
      { type: 'zone', start: 3.6, end: 4.9, at: [[-6.2, 10.4]], easing: 'easeOut' },
    ]),

    // ---- Cornerbacks: squat and read (Cover 2).
    track('cb1', 'CB1', 'defense', 21, [20.6, 7.6], [
      { type: 'zone', start: 2.0, end: 2.8, at: [[20.9, 9.8]], easing: 'linear', smooth: false },
      { type: 'break', start: 2.8, end: 3.5, at: [[20.2, 7.8], [20.0, 6.9]], easing: 'linear', smooth: false },
      { type: 'zone', start: 3.5, end: 5.0, at: [[20.0, 6.5]], easing: 'easeOut', smooth: false },
    ]),
    track('cb2', 'CB2', 'defense', 24, [-20.6, 7.6], [
      { type: 'zone', start: 2.0, end: 2.8, at: [[-20.8, 9.9]], easing: 'linear', smooth: false },
      { type: 'zone', start: 2.8, end: 4.4, at: [[-19.4, 12.6], [-18.2, 13.6]], easing: 'linear' },
      { type: 'zone', start: 4.4, end: 5.5, at: [[-17.8, 14.0]], easing: 'easeOut' },
    ]),

    // ---- Safeties: deep halves, then drive on the breaks.
    track('fs', 'FS', 'defense', 31, [8.6, 15.5], [
      { type: 'zone', start: 2.0, end: 3.4, at: [[9.2, 18.4], [9.6, 21.2]], easing: 'linear' },
      { type: 'break', start: 3.4, end: 4.8, at: [[11.2, 20.4], [13.6, 18.2]], easing: 'linear' },
      { type: 'break', start: 4.8, end: 5.7, at: [[14.6, 17.4]], easing: 'easeOut' },
    ]),
    track('ss', 'SS', 'defense', 27, [-8.6, 15.5], [
      { type: 'zone', start: 2.0, end: 3.2, at: [[-9.2, 18.2], [-10.0, 21.6]], easing: 'linear' },
      { type: 'break', start: 3.2, end: 4.8, at: [[-11.2, 21.0], [-13.4, 19.0]], easing: 'linear' },
      { type: 'break', start: 4.8, end: 5.7, at: [[-14.2, 18.4]], easing: 'easeOut' },
    ]),
  ],
};
