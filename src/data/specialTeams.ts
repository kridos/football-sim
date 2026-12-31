import { PLAY_SCHEMA_VERSION, type PlayDocument, type PlayerTrack, type TimelineEvent, type Vec2 } from '../types/play';
import { makeEvent, makeTrack, type SegmentInit } from './trackBuilder';

/**
 * Special teams plays. The kicking team is the "offense" side (it drives toward
 * +Z like every other play) and the receiving team is the "defense" side.
 * The player with id "ret" fields the kick.
 */

export type SpecialPlayId = 'kickoff' | 'onside-kick' | 'punt' | 'field-goal';

export interface SpecialPlay {
  id: SpecialPlayId;
  name: string;
  summary: string;
  build: () => PlayDocument;
}

const SNAP = 2.0;

type Spot = [id: string, label: string, number: number, start: Vec2, segs: SegmentInit[]];

const team = (side: 'offense' | 'defense', spots: Spot[]): PlayerTrack[] =>
  spots.map(([id, label, number, start, segs]) => makeTrack(id, label, side, number, start, segs));

function special(
  id: SpecialPlayId,
  name: string,
  ballOn: number,
  duration: number,
  kickTime: number,
  offense: Spot[],
  defense: Spot[],
): PlayDocument {
  const events: TimelineEvent[] = [makeEvent('ev-snap', 'SNAP', SNAP), makeEvent('ev-kick', 'KICK', kickTime)];
  return {
    schemaVersion: PLAY_SCHEMA_VERSION,
    id: `special-${id}`,
    name,
    category: 'other',
    unit: 'special',
    ballOn,
    snapTime: SNAP,
    duration,
    offense: team('offense', offense),
    defense: team('defense', defense),
    events,
    coverageTag: 'Custom',
  };
}

/** Run to a point, then a second point. */
const run = (start: number, mid: number, end: number, a: Vec2, b: Vec2, type: SegmentInit['type'] = 'stem'): SegmentInit[] => [
  { type, start, end: mid, at: [a], easing: 'linear' },
  { type: 'break', start: mid, end, at: [b], easing: 'easeOut' },
];

const COVER_LANES = [-23, -18, -13, -8, -3.5, 3.5, 8, 13, 18, 23];

function kickoff(): PlayDocument {
  const cover: Spot[] = COVER_LANES.map((x, i) => [
    `cov${i + 1}`, `L${i + 1}`, 30 + i, [x, -1], run(SNAP - 0.1, 5.6, 8.2, [x * 0.86, 27], [x * 0.42 + 1.5, 41 + Math.abs(x) * 0.1]),
  ]);
  const block = (id: string, label: string, n: number, x: number, z: number, back: number): Spot => [
    id, label, n, [x, z], run(SNAP + 0.4, 5.4, 7.8, [x * 0.75, back], [x * 0.6 + 1, back - 2.5], 'zone'),
  ];
  return special('kickoff', 'Kickoff', 35, 9, SNAP, [
    ['k', 'K', 3, [2.2, -7.5], [
      { type: 'motion', start: 0.6, end: SNAP, at: [[0.4, -0.5]], easing: 'easeIn' },
      { type: 'stem', start: SNAP, end: 7.5, at: [[0, 18]], easing: 'easeOut' },
    ]],
    ...cover,
  ], [
    ...[-18, -9, 0, 9, 18].map((x, i) => block(`fr${i + 1}`, `F${i + 1}`, 50 + i, x, 11, 34)),
    ...[-14, -5, 5, 14].map((x, i) => block(`up${i + 1}`, `U${i + 1}`, 80 + i, x, 28, 42)),
    block('pb', 'PB', 33, -6, 50, 50),
    ['ret', 'KR', 5, [2, 57], [
      { type: 'zone', start: 4.2, end: 5.8, at: [[1, 58]], easing: 'easeInOut' },
      { type: 'break', start: 6.1, end: 8.8, at: [[2.5, 50], [6, 39]], easing: 'easeIn' },
    ]],
  ]);
}

function onsideKick(): PlayDocument {
  // The whole kicking team loads up on the left (+X) side.
  const lanes = [4, 6.5, 9, 11.5, 14, 16.5, 19, 21.5, -5, -12];
  return special('onside-kick', 'Onside Kick', 35, 5.5, SNAP, [
    ['k', 'K', 3, [-1.6, -5], [
      { type: 'motion', start: 1.0, end: SNAP, at: [[-0.3, -0.4]], easing: 'easeIn' },
      { type: 'stem', start: SNAP, end: 4, at: [[6, 9]], easing: 'easeOut' },
    ]],
    ...lanes.map((x, i): Spot => [
      `cov${i + 1}`, `L${i + 1}`, 30 + i, [x, -1],
      run(SNAP - 0.1, 3.3, 4.6, [x + (12 - x) * 0.25, 9.4], [12 + (x - 12) * 0.35, 11.6]),
    ]),
  ], [
    ['ret', 'H3', 81, [12, 11.5], [{ type: 'zone', start: 2.3, end: 3.0, at: [[12, 11]], easing: 'easeInOut' }]],
    ...[[4, 11.5], [8, 11.5], [16, 11.5], [20, 11.5], [6, 17], [11, 17], [16, 17], [-6, 13], [-14, 15], [0, 40]].map(
      ([x, z], i): Spot => [
        `h${i + 1}x`, `H${i < 2 ? i + 1 : i + 2}`, 60 + i, [x, z],
        run(SNAP + 0.2, 3.4, 4.8, [x + (12 - x) * 0.3, z - 1], [x + (12 - x) * 0.55, Math.max(12.5, z - 3)], 'zone'),
      ],
    ),
  ]);
}

function punt(): PlayDocument {
  const kick = SNAP + 2.0;
  const protect = (id: string, label: string, n: number, x: number, z: number): Spot => [
    id, label, n, [x, z], [
      { type: 'block', start: SNAP, end: kick, at: [[x * 1.05, z - 1.6]], easing: 'easeOut' },
      { type: 'stem', start: kick + 0.1, end: 7.6, at: [[x * 1.8, 16], [x * 1.4, 32]], easing: 'linear' },
      { type: 'break', start: 7.6, end: 9.4, at: [[x * 0.8 + 1, 39]], easing: 'easeOut' },
    ],
  ];
  const rush = (id: string, label: string, n: number, x: number): Spot => [
    id, label, n, [x, 1], [
      { type: 'blitz', start: SNAP, end: 3.8, at: [[x * 0.9, -4.5]], easing: 'linear' },
      { type: 'zone', start: 4.2, end: 8.4, at: [[x * 1.3, 14], [x * 1.2, 30]], easing: 'easeInOut' },
    ],
  ];
  const vise = (id: string, label: string, n: number, side: 1 | -1): Spot => [
    id, label, n, [side * 21.6, 2], [
      { type: 'zone', start: SNAP, end: 7.4, at: [[side * 21, 18], [side * 12, 37]], easing: 'linear' },
      { type: 'zone', start: 7.4, end: 9, at: [[side * 9, 40]], easing: 'easeOut' },
    ],
  ];
  const gunner = (id: string, label: string, n: number, side: 1 | -1): Spot => [
    id, label, n, [side * 22.5, -0.6], [
      { type: 'stem', start: SNAP, end: 7.2, at: [[side * 23, 20], [side * 10, 38]], easing: 'linear' },
      { type: 'break', start: 7.2, end: 9, at: [[side * 3 + 2, 40.5]], easing: 'easeOut' },
    ],
  ];
  return special('punt', 'Punt', 30, 10.5, kick, [
    protect('ls', 'LS', 49, 0, -0.45),
    protect('pg1', 'LG', 64, 1.8, -0.6), protect('pg2', 'RG', 66, -1.8, -0.6),
    protect('pt1', 'LT', 74, 3.7, -0.8), protect('pt2', 'RT', 76, -3.7, -0.8),
    protect('w1', 'LW', 45, 5.6, -1.2), protect('w2', 'RW', 46, -5.6, -1.2),
    protect('pp', 'PP', 41, -1.4, -5),
    gunner('g1', 'G1', 23, 1), gunner('g2', 'G2', 25, -1),
    ['p', 'P', 15, [0, -13.5], [
      { type: 'dropback', start: 2.9, end: kick, at: [[-0.4, -11]], easing: 'easeIn' },
      { type: 'stem', start: 4.6, end: 9, at: [[0, 2]], easing: 'easeOut' },
    ]],
  ], [
    rush('r1', 'R1', 91, 4.8), rush('r2', 'R2', 95, 2.8), rush('r3', 'R3', 99, 0.9),
    rush('r4', 'R4', 93, -0.9), rush('r5', 'R5', 90, -2.8), rush('r6', 'R6', 92, -4.8),
    rush('r7', 'R7', 54, 7), rush('r8', 'R8', 52, -7),
    vise('v1', 'V1', 21, 1), vise('v2', 'V2', 24, -1),
    ['ret', 'PR', 5, [2, 41], [
      { type: 'zone', start: 5, end: 7.6, at: [[1.6, 42]], easing: 'easeInOut' },
      { type: 'break', start: 8.3, end: 10.3, at: [[5, 39], [12, 35]], easing: 'easeIn' },
    ]],
  ]);
}

function fieldGoal(): PlayDocument {
  const kick = SNAP + 1.35;
  const wall: [string, string, number, number, number][] = [
    ['ls', 'LS', 49, 0, -0.45], ['fg1', 'LG', 64, 1.5, -0.6], ['fg2', 'RG', 66, -1.5, -0.6],
    ['ft1', 'LT', 74, 3, -0.7], ['ft2', 'RT', 76, -3, -0.7], ['fe1', 'LE', 86, 4.5, -0.8],
    ['fe2', 'RE', 87, -4.5, -0.8], ['fw1', 'LW', 45, 5.8, -1.7], ['fw2', 'RW', 46, -5.8, -1.7],
  ];
  return special('field-goal', 'Field Goal', 80, 6, kick, [
    ...wall.map(([id, label, n, x, z]): Spot => [
      id, label, n, [x, z], [{ type: 'block', start: SNAP, end: 3.4, at: [[x * 1.02, z - 0.5]], easing: 'easeOut' }],
    ]),
    ['h', 'H', 15, [-0.5, -7.2], []],
    ['k', 'K', 3, [2.6, -9.8], [
      { type: 'motion', start: SNAP + 0.35, end: kick, at: [[1.0, -8.3], [-0.2, -7.1]], easing: 'easeIn' },
      { type: 'stem', start: kick, end: 4.2, at: [[-0.7, -5.9]], easing: 'easeOut' },
    ]],
  ], [
    ...[0.8, -0.8, 2.3, -2.3, 3.8, -3.8].map((x, i): Spot => [
      `r${i + 1}`, `R${i + 1}`, 90 + i, [x, 0.95], [{ type: 'blitz', start: SNAP, end: 3.5, at: [[x * 0.9, -3.4]], easing: 'linear' }],
    ]),
    ...([1, -1] as const).map((side, i): Spot => [
      `edge${i + 1}`, `E${i + 1}`, 21 + i, [side * 7, 0.9],
      [{ type: 'blitz', start: SNAP, end: 3.55, at: [[side * 6.6, -2.4], [side * 2, -5.6]], easing: 'linear' }],
    ]),
    ...([3.5, -3.5] as const).map((x, i): Spot => [
      `s${i + 1}`, `S${i + 1}`, 31 + i, [x, 6], [{ type: 'zone', start: SNAP, end: 4, at: [[x * 1.4, 7]], easing: 'easeOut' }],
    ]),
    ['ret', 'FS', 5, [0, 16], [{ type: 'zone', start: 3.4, end: 5, at: [[0, 19]], easing: 'easeOut' }]],
  ]);
}

export const SPECIAL_PLAYS: SpecialPlay[] = [
  { id: 'kickoff', name: 'Kickoff', summary: 'Ten players sprint down in lanes so the returner has nowhere to cut.', build: kickoff },
  { id: 'onside-kick', name: 'Onside Kick', summary: 'A short kick to an overloaded side. The kicking team tries to get it back.', build: onsideKick },
  { id: 'punt', name: 'Punt', summary: 'Protect for two seconds, then release. The gunners race to the returner.', build: punt },
  { id: 'field-goal', name: 'Field Goal', summary: 'Snap, hold and kick in about 1.3 seconds behind a nine-man wall.', build: fieldGoal },
];
