import { PLAY_UNITS, type PlayDocument, type PlayUnit } from '../types/play';
import { SPECIAL_PLAYS, type SpecialPlayId } from './specialTeams';
import {
  STARTER_CONCEPTS,
  STARTER_COVERAGES,
  buildDefenseCall,
  buildStarterPlay,
  type StarterConceptId,
  type StarterCoverage,
} from './starterPlays';

/** Plain-language notes for the Learn screen, one card per play type. */
export interface LearnNote {
  /** What happens, for someone who has never seen the play. */
  what: string;
  /** When it works, or what it is weak against. */
  when: string;
  /** The one thing to watch when you run it in the Studio. */
  watch: string;
}

const CONCEPT_NOTES: Record<StarterConceptId, LearnNote> = {
  smash: {
    what: 'The outside receiver stops short while the slot runs a corner route over his head.',
    when: 'Beats Cover 2, where the corner has to choose between the two.',
    watch: 'The cornerback. If he sinks, throw short. If he sits, throw the corner route.',
  },
  flood: {
    what: 'Three receivers go to the same side at three depths: short, medium and deep.',
    when: 'Beats zone, mainly Cover 3, because two defenders cannot cover three levels.',
    watch: 'The flat defender. Throw over him if he stays low, under him if he drops.',
  },
  mesh: {
    what: 'Two receivers cross so close that their defenders run into each other.',
    when: 'Beats man coverage. Against zone the crossers sit down in open grass.',
    watch: 'The spot where the crossers meet, then who comes out of it free.',
  },
  'four-verticals': {
    what: 'Four receivers run straight down the field and stretch the deep defenders.',
    when: 'Beats Cover 3, which has three deep defenders for four routes.',
    watch: 'The middle safety. Throw to the seam he leaves.',
  },
  stick: {
    what: 'A quick throw. The slot runs six yards and turns out while the back swings wide.',
    when: 'A safe call on third and short, or against a blitz.',
    watch: 'The outside linebacker. He cannot cover both the stick and the swing.',
  },
  dagger: {
    what: 'The slot clears out deep and the outside receiver digs into the space behind him.',
    when: 'Good on second or third and long when there is time to throw.',
    watch: 'The safety. Once he turns to run with the slot, the dig is open.',
  },
  'inside-zone': {
    what: 'The whole line steps the same way and the back picks the first gap that opens.',
    when: 'The base run for most teams. Works against almost any front.',
    watch: 'The double teams at the point of attack and the one cut by the back.',
  },
  power: {
    what: 'The line blocks down to one side and a guard pulls around to lead through the hole.',
    when: 'Short yardage, or when the defense is light in the box.',
    watch: 'The pulling guard. The back follows him.',
  },
  'jet-sweep': {
    what: 'A receiver is already at full speed when he takes the handoff and runs wide.',
    when: 'Beats defenses that crowd the middle.',
    watch: 'The race to the corner between the runner and the outside linebacker.',
  },
  bootleg: {
    what: 'The line and back fake a run one way and the quarterback rolls out the other way.',
    when: 'After a few successful runs, when linebackers chase the fake.',
    watch: 'The three receivers in front of the quarterback at three depths.',
  },
  'hb-screen': {
    what: 'The line lets the rush through on purpose, then the back catches a short pass behind blockers.',
    when: 'Beats a heavy pass rush or a blitz.',
    watch: 'The linemen releasing to the side in front of the back.',
  },
  'glance-rpo': {
    what: 'A run and a quick pass in one play. The quarterback decides after the snap.',
    when: 'When one linebacker has to cover both the run and the slant.',
    watch: 'That linebacker. If he steps up, throw behind him. If he drops, hand it off.',
  },
  'speed-option': {
    what: 'The quarterback runs at an unblocked defender, then keeps the ball or pitches it to the back.',
    when: 'Beats an aggressive end. Very hard to stop with a fast quarterback.',
    watch: 'The end left unblocked. If he takes the quarterback, the pitch is open.',
  },
};

const COVERAGE_NOTES: Record<StarterCoverage, LearnNote> = {
  'Cover 2': {
    what: 'Two safeties split the deep field in half and five defenders cover underneath.',
    when: 'Strong against short passes. Weak down the deep middle and behind the corners.',
    watch: 'The gap along the sideline between the corner and the safety.',
  },
  'Cover 3': {
    what: 'Three defenders each take a deep third and four cover underneath.',
    when: 'Balanced against run and pass. Weak in the seams and the flats.',
    watch: 'The strong safety coming down toward the line.',
  },
  'Cover 4': {
    what: 'Four defenders each take a deep quarter of the field.',
    when: 'Protects against long passes. Gives up short throws and runs.',
    watch: 'How much open grass is left in the flats.',
  },
  'Cover 1': {
    what: 'Every receiver is covered man to man with one safety deep in the middle.',
    when: 'Good with strong cornerbacks. Weak against crossing routes.',
    watch: 'The strong safety, who drops to take away short crossers.',
  },
  'Cover 0': {
    what: 'Man coverage with no deep help. Both safeties rush the quarterback.',
    when: 'A gamble near the goal line or on third down. One missed cover is a touchdown.',
    watch: 'Whether the ball is out before the extra rushers arrive.',
  },
  'Double A Blitz': {
    what: 'Two linebackers rush through the gaps on each side of the center.',
    when: 'Creates the fastest pressure up the middle. Weak against screens and quick throws.',
    watch: 'The center, who can only block one of them.',
  },
};

const SPECIAL_NOTES: Record<SpecialPlayId, LearnNote> = {
  kickoff: {
    what: 'Starts each half and follows every score. The kicking team runs down to tackle the returner.',
    when: 'A deep kick with long hang time gives the coverage time to arrive.',
    watch: 'The lanes. If one player leaves his lane, the returner runs through it.',
  },
  'onside-kick': {
    what: 'A deliberately short kick. It must go 10 yards before the kicking team can recover it.',
    when: 'Late in a game when you are behind and need the ball back.',
    watch: 'Eight players loaded to one side and all going for the ball.',
  },
  punt: {
    what: 'On fourth down, the offense kicks the ball away to push the opponent back.',
    when: 'Fourth and long outside field goal range.',
    watch: 'The two gunners out wide, who are the first to reach the returner.',
  },
  'field-goal': {
    what: 'Worth three points. The holder places the ball and the kicker sends it between the posts.',
    when: 'Fourth down when close enough. This one is a 37-yard try.',
    watch: 'The edge rushers. The ball must be gone before they get there.',
  },
};

export interface LearnCard extends LearnNote {
  id: string;
  unit: PlayUnit;
  name: string;
  tag: string;
  build: () => PlayDocument;
}

export const LEARN_CARDS: LearnCard[] = [
  ...STARTER_CONCEPTS.map((c) => ({
    ...CONCEPT_NOTES[c.id],
    id: c.id,
    unit: 'offense' as const,
    name: c.name,
    tag: c.category,
    build: () => buildStarterPlay(c.id, 'Cover 3'),
  })),
  ...STARTER_COVERAGES.map((coverage) => ({
    ...COVERAGE_NOTES[coverage],
    id: coverage,
    unit: 'defense' as const,
    name: coverage,
    tag: coverage === 'Double A Blitz' ? 'blitz' : coverage === 'Cover 1' || coverage === 'Cover 0' ? 'man' : 'zone',
    build: () => buildDefenseCall(coverage, 'flood'),
  })),
  ...SPECIAL_PLAYS.map((p) => ({
    ...SPECIAL_NOTES[p.id],
    id: p.id,
    unit: 'special' as const,
    name: p.name,
    tag: 'kick',
    build: p.build,
  })),
];

export const unitLabel = (unit: PlayUnit): string => PLAY_UNITS.find((u) => u.id === unit)!.label;
