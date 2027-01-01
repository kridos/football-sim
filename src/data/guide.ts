import { LEARN_CARDS } from './learn';
import type { SpecialPlayId } from './specialTeams';
import { playUnit, type PlayDocument } from '../types/play';
import { STARTER_CONCEPTS, STARTER_COVERAGES, identifyStarter, type StarterConceptId, type StarterCoverage } from './starterPlays';

/**
 * The longer notes for the Play guide: why a play exists, how it unfolds, what it beats and
 * what to call with it. Matchups are written once, on the offense side. The coverage pages
 * read the same data the other way around.
 */
interface Lesson {
  why: string;
  steps: string[];
  /** Other calls that make this one better. */
  pairs: { id: string; why: string }[];
}

type Matchups = Partial<Record<StarterCoverage, string>>;

export const CONCEPT_LESSONS: Record<StarterConceptId, Lesson & { good: Matchups; bad: Matchups }> = {
  smash: {
    why: 'Puts one cornerback between a short route and a deep one, so whatever he does is wrong.',
    steps: [
      'The outside receiver runs about five yards and turns around.',
      'The slot receiver goes upfield, then breaks toward the corner behind him.',
      'The quarterback watches the cornerback and throws to the receiver he leaves.',
    ],
    good: {
      'Cover 2': 'The corner covers short and the safety is far away, so there is a big hole along the sideline.',
      'Cover 4': 'The corner bails deep, which leaves the short route wide open.',
    },
    bad: { 'Cover 3': 'The corner is already deep, right where the corner route is going. Take the short throw.' },
    pairs: [
      { id: 'four-verticals', why: 'Starts the same way, so a safety who jumps the corner route gets beaten deep.' },
      { id: 'stick', why: 'Another short throw outside that keeps the corner coming up.' },
    ],
  },
  flood: {
    why: 'Sends more receivers to one side than the zone has defenders there.',
    steps: [
      'One receiver runs deep and takes the cornerback with him.',
      'A second receiver breaks out at medium depth.',
      'A third goes short to the flat. The quarterback reads them from deep to short.',
    ],
    good: { 'Cover 3': 'One corner and one flat defender have to cover three levels.' },
    bad: {
      'Cover 1': 'Each receiver has his own defender, so there is no zone to overload.',
      'Cover 0': 'The routes take time and the extra rushers get there first.',
    },
    pairs: [
      { id: 'bootleg', why: 'The same three levels, with a run fake in front of them.' },
      { id: 'inside-zone', why: 'Keeps the linebackers close to the line, which opens the medium route.' },
    ],
  },
  mesh: {
    why: 'Uses crossing receivers to shake off defenders who have to follow them.',
    steps: [
      'Two receivers run shallow routes at each other and pass almost shoulder to shoulder.',
      'Their defenders have to go around the traffic and fall a step behind.',
      'The quarterback hits the first crosser who comes out of it free.',
    ],
    good: {
      'Cover 1': 'The defenders chasing the crossers get stuck behind each other.',
      'Cover 0': 'The ball comes out quickly and nobody is deep to stop a long run after the catch.',
    },
    bad: { 'Cover 2': 'Five defenders wait underneath and pass the crossers along. Stop in the gaps instead.' },
    pairs: [
      { id: 'four-verticals', why: 'Pushes defenders deep, which gives the crossers more room.' },
      { id: 'hb-screen', why: 'Punishes a defense that rushes harder to stop the quick throws.' },
    ],
  },
  'four-verticals': {
    why: 'Forces the deep defenders to choose, because there are more deep routes than deep defenders.',
    steps: [
      'Four receivers run straight upfield, spread across the whole width.',
      'The two inside routes go up the seams, on either side of the middle safety.',
      'The quarterback looks at that safety and throws to the seam he is not in.',
    ],
    good: {
      'Cover 3': 'Four routes against three deep defenders.',
      'Cover 2': 'The two safeties split wide and the deep middle opens between them.',
    },
    bad: {
      'Cover 4': 'Four deep defenders for four deep routes.',
      'Double A Blitz': 'The routes need about three seconds and the rush arrives first.',
    },
    pairs: [
      { id: 'dagger', why: 'Looks the same at first, then breaks in under the retreating defense.' },
      { id: 'hb-screen', why: 'Everybody has run deep, so the back has space in front of him.' },
    ],
  },
  stick: {
    why: 'A quick, safe gain that asks one defender to cover two short routes.',
    steps: [
      'The slot receiver runs about six yards and turns away from the nearest defender.',
      'A teammate goes to the flat at the same time.',
      'The quarterback reads the outside linebacker and throws right away.',
    ],
    good: {
      'Cover 3': 'The flat defender is alone with two short routes.',
      'Cover 4': 'Four men are deep, which leaves few defenders for short throws.',
      'Double A Blitz': 'The ball is gone before the blitz arrives.',
    },
    bad: { 'Cover 1': 'A tight defender can break on the short turn, with help sitting inside.' },
    pairs: [
      { id: 'four-verticals', why: 'Beats defenders who creep up to stop the short throw.' },
      { id: 'inside-zone', why: 'The run and the quick pass want the same linebacker.' },
    ],
  },
  dagger: {
    why: 'Clears out the middle of the field, then puts a receiver in the empty space.',
    steps: [
      'The slot receiver runs deep up the seam and takes the safety along.',
      'The outside receiver goes about 12 to 15 yards and breaks inside.',
      'The quarterback waits for the linebackers to pass, then throws in behind them.',
    ],
    good: {
      'Cover 3': 'The middle safety has to run with the seam, which leaves the dig alone behind the linebackers.',
      'Cover 4': 'The safety takes the deep slot route, so the space under him is open.',
    },
    bad: {
      'Cover 0': 'It takes too long with no extra blockers.',
      'Double A Blitz': 'Pressure up the middle lands before the receiver makes his cut.',
    },
    pairs: [
      { id: 'four-verticals', why: 'The defense has to respect the deep route for the dig to open.' },
      { id: 'inside-zone', why: 'Holds the linebackers near the line, in front of the throw.' },
    ],
  },
  'inside-zone': {
    why: 'A steady run that needs no perfect hole. The back takes whichever gap opens.',
    steps: [
      'Every lineman steps the same way and blocks whoever is in his path.',
      'Two linemen double a defender, then one moves on to a linebacker.',
      'The back is patient, picks one gap, and cuts upfield once.',
    ],
    good: {
      'Cover 2': 'Two deep safeties mean one fewer defender near the line.',
      'Cover 4': 'Four defenders start deep, so the blockers have the numbers.',
    },
    bad: {
      'Double A Blitz': 'Two linebackers run straight through the gaps the back wants.',
      'Cover 0': 'Everyone is near the line, so somebody is left unblocked.',
    },
    pairs: [
      { id: 'bootleg', why: 'Looks identical until the quarterback comes out the other side with the ball.' },
      { id: 'glance-rpo', why: 'Adds a throw behind the linebacker who is stopping the run.' },
    ],
  },
  power: {
    why: 'Brings an extra blocker to one spot, for when you must have a yard or two.',
    steps: [
      'The linemen on the play side block down, toward the center.',
      'The guard from the other side pulls around to the hole.',
      'The back follows the guard through it.',
    ],
    good: { 'Cover 2': 'Few defenders near the line and one more blocker at the hole.' },
    bad: {
      'Double A Blitz': 'A blitzing linebacker can run through the space the guard just left.',
      'Cover 0': 'Extra defenders at the line fill the hole from the side.',
    },
    pairs: [
      { id: 'jet-sweep', why: 'Goes wide when the defense packs the middle to stop power.' },
      { id: 'bootleg', why: 'Uses the same hard run look to get a receiver open.' },
    ],
  },
  'jet-sweep': {
    why: 'Gets a fast player to the edge before the defense can move sideways.',
    steps: [
      'The receiver runs across the formation before the snap.',
      'He takes the ball at full speed, right after the snap.',
      'His blockers seal the edge and he turns up the sideline.',
    ],
    good: {
      'Double A Blitz': 'The blitzing linebackers go inside, away from the ball.',
      'Cover 1': 'His defender has to chase him across the whole field.',
    },
    bad: { 'Cover 2': 'The cornerback stays near the line and is waiting on the edge.' },
    pairs: [
      { id: 'inside-zone', why: 'Defenders who chase the sweep leave the middle open.' },
      { id: 'power', why: 'One goes wide, one goes inside, so nobody can guess.' },
    ],
  },
  bootleg: {
    why: 'Makes the defense run the wrong way, then gives the quarterback an open side of the field.',
    steps: [
      'The line and the back act out a run to one side.',
      'The quarterback hides the ball and rolls to the other side.',
      'Receivers cross at three depths in front of him. He throws, or runs if nobody comes.',
    ],
    good: {
      'Cover 3': 'The flat defender has to pick between the quarterback and the short route.',
      'Cover 1': 'Defenders chase receivers across the field and lose a step.',
    },
    bad: { 'Cover 0': 'An unblocked rusher off the edge can meet the quarterback as he turns.' },
    pairs: [
      { id: 'inside-zone', why: 'The fake only works if this run has been hurting them.' },
      { id: 'power', why: 'Another run the defense has to charge at.' },
    ],
  },
  'hb-screen': {
    why: 'Turns a strong pass rush into a problem for the defense.',
    steps: [
      'The line blocks for a moment, then lets the rushers go by.',
      'The back slips out behind them and turns around for a short pass.',
      'Three linemen are now in front of him with nobody but smaller defenders to block.',
    ],
    good: { 'Double A Blitz': 'The two blitzers run past the play, so nobody is left in the middle.' },
    bad: { 'Cover 1': 'One defender follows the back wherever he goes and can be there at the catch.' },
    pairs: [
      { id: 'four-verticals', why: 'Teaches the rushers to charge and sends the coverage deep.' },
      { id: 'dagger', why: 'A slow pass that invites pressure, which the screen then punishes.' },
    ],
  },
  'glance-rpo': {
    why: 'Makes one defender wrong every time, because the quarterback decides after seeing him move.',
    steps: [
      'The line blocks a normal inside run.',
      'The quarterback holds the ball at the back and watches one linebacker.',
      'If the linebacker comes up, he keeps it and throws the quick route behind him.',
      'If the linebacker drops back, he hands it off.',
    ],
    good: {
      'Cover 3': 'The outside linebacker has to stop the run and cover the glance route.',
      'Cover 4': 'The safeties help against the run, which leaves space behind them.',
    },
    bad: {
      'Cover 1': 'The receiver has his own defender, so stepping up costs the linebacker nothing.',
      'Cover 0': 'Everyone is matched up and extra rushers hurry the decision.',
    },
    pairs: [
      { id: 'inside-zone', why: 'The run half of this play. It has to be a real threat.' },
      { id: 'stick', why: 'Another quick throw at the same linebacker.' },
    ],
  },
  'speed-option': {
    why: 'Leaves a defender unblocked on purpose and makes him choose between two runners.',
    steps: [
      'The line ignores the defender at the end and blocks everyone else.',
      'The quarterback runs right at him, with the back alongside and a little behind.',
      'If the defender comes at the quarterback, he pitches the ball to the back.',
      'If the defender stays with the back, he keeps it and turns upfield.',
    ],
    good: {
      'Cover 1': 'Man defenders have their backs turned and nobody is assigned to the quarterback.',
      'Cover 0': 'Get past the first line and there is no safety behind it.',
    },
    bad: {
      'Cover 2': 'The cornerback is close to the line and can take the pitch.',
      'Cover 4': 'The safeties come up fast once they see a run.',
    },
    pairs: [
      { id: 'inside-zone', why: 'Holds the defense inside so the edge is thin.' },
      { id: 'four-verticals', why: 'Keeps the safeties honest when they start charging the option.' },
    ],
  },
};

export const COVERAGE_LESSONS: Record<StarterCoverage, Lesson> = {
  'Cover 2': {
    why: 'Takes away short passes to the outside while keeping two defenders deep.',
    steps: [
      'Two safeties each take half of the deep field.',
      'The cornerbacks stay short and hit the receivers as they start their routes.',
      'Three linebackers cover the short middle and four linemen rush.',
    ],
    pairs: [
      { id: 'Cover 4', why: 'Looks the same before the snap, with two safeties deep.' },
      { id: 'Double A Blitz', why: 'Brings pressure from a look that seems safe.' },
    ],
  },
  'Cover 3': {
    why: 'A balanced call: three men deep and an extra defender close to stop the run.',
    steps: [
      'The cornerbacks and one safety each take a third of the deep field.',
      'The other safety comes down near the line.',
      'Four defenders split the short zones and four rush.',
    ],
    pairs: [
      { id: 'Cover 1', why: 'Looks the same before the snap, with one safety deep.' },
      { id: 'Double A Blitz', why: 'Makes the quarterback hurry the throws this coverage leaves open.' },
    ],
  },
  'Cover 4': {
    why: 'Stops the long pass by keeping four defenders behind everything.',
    steps: [
      'Two cornerbacks and two safeties each take a quarter of the deep field.',
      'Three linebackers cover everything short.',
      'The safeties can still come up quickly if they see a run.',
    ],
    pairs: [
      { id: 'Cover 2', why: 'Same look before the snap, but the corners stay short.' },
      { id: 'Cover 1', why: 'Takes away the short throws this one allows.' },
    ],
  },
  'Cover 1': {
    why: 'Sticks a defender to every receiver and keeps one safety back for mistakes.',
    steps: [
      'Each receiver is followed by one defender for the whole play.',
      'One safety stays deep in the middle.',
      'The other safety helps against short routes across the middle.',
    ],
    pairs: [
      { id: 'Cover 3', why: 'Same look before the snap, but zone after it.' },
      { id: 'Cover 0', why: 'The same man coverage with the deep safety rushing instead.' },
    ],
  },
  'Cover 0': {
    why: 'Sends more rushers than the offense can block and hopes they get there in time.',
    steps: [
      'Every receiver is covered man to man.',
      'Both safeties rush too, so nobody stays deep.',
      'The quarterback has about two seconds.',
    ],
    pairs: [
      { id: 'Cover 1', why: 'The safer version. Mix them so the quarterback cannot be sure.' },
      { id: 'Cover 4', why: 'Show the rush, then drop back and take away the quick answer.' },
    ],
  },
  'Double A Blitz': {
    why: 'Attacks the shortest path to the quarterback, on both sides of the center.',
    steps: [
      'Two linebackers stand in the gaps beside the center.',
      'Both rush at the snap. The center can only block one.',
      'The defenders behind them cover for the missing linebackers.',
    ],
    pairs: [
      { id: 'Cover 3', why: 'Line up the same way, then have the linebackers drop into zones.' },
      { id: 'Cover 2', why: 'After a few blitzes, the quick throw goes right to a waiting corner.' },
    ],
  },
};

export const SPECIAL_LESSONS: Record<SpecialPlayId, Lesson> = {
  kickoff: {
    why: 'Gives the ball to the other team as far from your end zone as possible.',
    steps: [
      'The kicker sends the ball high and deep.',
      'Ten teammates run downfield, each in his own lane.',
      'They close in on the returner from every side.',
    ],
    pairs: [{ id: 'onside-kick', why: 'Lining up the same way hides the short kick.' }],
  },
  'onside-kick': {
    why: 'Trades field position for a chance to keep the ball.',
    steps: [
      'Most of the kicking team lines up on one side.',
      'The kicker bounces the ball just past ten yards.',
      'Everybody goes for it. After ten yards either team can take it.',
    ],
    pairs: [{ id: 'kickoff', why: 'The normal kick makes the other team line up deep.' }],
  },
  punt: {
    why: 'Swaps the ball for field position when a fourth down is too long to try.',
    steps: [
      'The ball is snapped far back to the punter.',
      'The line holds for a moment while two gunners race down the outside.',
      'The punter kicks it high so the gunners arrive with the ball.',
    ],
    pairs: [{ id: 'field-goal', why: 'The other fourth-down choice, once you are close enough.' }],
  },
  'field-goal': {
    why: 'Takes three points when a touchdown is unlikely.',
    steps: [
      'The ball is snapped to the holder, about seven yards back.',
      'He stands it up while the line blocks shoulder to shoulder.',
      'The kicker sends it between the posts.',
    ],
    pairs: [{ id: 'punt', why: 'The safer choice when the kick is too long.' }],
  },
};

export type MatchupGrade = 'good' | 'even' | 'bad';

export function matchup(concept: StarterConceptId, coverage: StarterCoverage): { grade: MatchupGrade; why: string } {
  const { good, bad } = CONCEPT_LESSONS[concept];
  if (good[coverage]) return { grade: 'good', why: good[coverage] };
  if (bad[coverage]) return { grade: 'bad', why: bad[coverage] };
  return { grade: 'even', why: 'No clear edge. It comes down to who plays it better.' };
}

/** A play's good and bad matchups. For a coverage, "good" means the plays it stops. */
export function matchupsFor(id: string): { good: { id: string; why: string }[]; bad: { id: string; why: string }[] } {
  const rows = (grade: MatchupGrade) =>
    id in CONCEPT_LESSONS
      ? STARTER_COVERAGES.map((c) => ({ id: c as string, ...matchup(id as StarterConceptId, c) })).filter((m) => m.grade === grade)
      : id in COVERAGE_LESSONS
        ? STARTER_CONCEPTS.map((c) => ({ id: c.id as string, ...matchup(c.id, id as StarterCoverage) })).filter((m) => m.grade === grade)
        : [];
  return id in COVERAGE_LESSONS ? { good: rows('bad'), bad: rows('good') } : { good: rows('good'), bad: rows('bad') };
}

/** What a play is good against, for its playbook page: your own words, or the guide's for a play it knows. */
export function goodAgainst(play: PlayDocument): string {
  if (play.goodAgainst !== undefined) return play.goodAgainst;
  const starter = identifyStarter(play.id);
  if (!starter) return '';
  const name = (id: string) => STARTER_CONCEPTS.find((c) => c.id === id)?.name ?? id;
  return matchupsFor(playUnit(play) === 'defense' ? starter.coverage : starter.conceptId)
    .good.slice(0, 3)
    .map(({ id, why }) => `${name(id)}: ${why}`)
    .join('\n');
}

export const lessonFor = (id: string): Lesson =>
  ({ ...CONCEPT_LESSONS, ...COVERAGE_LESSONS, ...SPECIAL_LESSONS } as Record<string, Lesson>)[id];

export const GUIDE_GROUPS: { title: string; about: string; ids: string[] }[] = [
  { title: 'Runs', about: 'Hand the ball off and gain steady yards.', ids: ['inside-zone', 'power', 'jet-sweep'] },
  { title: 'Options', about: 'The quarterback decides after the snap.', ids: ['speed-option', 'glance-rpo'] },
  { title: 'Quick and medium passes', about: 'Two or three routes that put one defender in a bind.', ids: ['stick', 'smash', 'mesh', 'flood'] },
  { title: 'Deep passes', about: 'Take longer, gain more.', ids: ['dagger', 'four-verticals'] },
  { title: 'Fakes and screens', about: 'Look like one thing, then become another.', ids: ['bootleg', 'hb-screen'] },
  { title: 'Zone coverages', about: 'Each defender guards an area.', ids: ['Cover 2', 'Cover 3', 'Cover 4'] },
  { title: 'Man coverage and blitzes', about: 'Each defender guards a player, or rushes.', ids: ['Cover 1', 'Cover 0', 'Double A Blitz'] },
  { title: 'Kicking plays', about: 'Special teams.', ids: LEARN_CARDS.filter((c) => c.unit === 'special').map((c) => c.id) },
];

export const TERMS: [string, string][] = [
  ['Snap', 'The center passes the ball back and the play begins.'],
  ['Line of scrimmage', 'The line where the ball starts. Nobody crosses it before the snap.'],
  ['Man coverage', 'Each defender follows one receiver everywhere.'],
  ['Zone coverage', 'Each defender guards an area and takes whoever enters it.'],
  ['Read', 'What the quarterback looks at to decide where the ball goes. The first read is the first receiver he checks.'],
  ['Blitz', 'Extra defenders rush the quarterback instead of covering.'],
  ['Slot', 'The space between the outside receiver and the line, and the receiver who lines up there.'],
  ['Seam', 'The lane between two zone defenders, straight up the field.'],
  ['Flat', 'The short area near each sideline.'],
  ['Dig', 'A route that goes upfield, then breaks straight across the middle.'],
  ['Pull', 'A lineman leaves his spot and runs to block somewhere else.'],
  ['Pitch', 'A short toss sideways or backward to a runner.'],
  ['RPO', 'Run-pass option. The quarterback hands off or throws, depending on one defender.'],
  ['The box', 'The area near the line where most run defenders stand. Fewer men there makes running easier.'],
];

export const POSITIONS: [string, string, string][] = [
  ['QB', 'Quarterback', 'Starts with the ball. Throws it, hands it off, or runs.'],
  ['RB', 'Running back', 'Takes handoffs, catches short passes, helps block.'],
  ['WR', 'Wide receiver', 'Runs routes and catches passes.'],
  ['TE', 'Tight end', 'Blocks like a lineman and catches like a receiver.'],
  ['LT, LG, C, RG, RT', 'Offensive line', 'Five blockers. The center snaps the ball.'],
  ['DE, DT', 'Defensive line', 'Stop the run and rush the quarterback.'],
  ['LB', 'Linebacker', 'Stands behind the line. Stops runs and covers short passes.'],
  ['CB', 'Cornerback', 'Covers the outside receivers.'],
  ['FS, SS', 'Safeties', 'The last defenders. They help deep and against the run.'],
];
