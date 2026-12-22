import { countBucket, num, sel, tog, txt, type TemplateDefinition } from '../../templates/types';

/**
 * Power Quest Arena: a 2–3 minute physics RPG competition. Default 125 s: ~90 s of course and skill
 * collection, ~30 s of final power calculation and ranking, ~5 s of victory and MVP. Other lengths
 * scale (≈ 75 % course, 20 % calculation, 5 % celebration) and get more forks (skills) when longer.
 */
export const powerQuestDefinition: TemplateDefinition<'power-quest'> = {
  id: 'power-quest',
  name: 'Power Quest Arena',
  short: 'Power Quest',
  description: 'Balls race a branching course collecting skills; the final calculation reveals who is strongest',
  category: 'competition',
  legacy: false,
  objectTypes: ['circle'],
  environments: ['branching-course'],
  mechanics: ['collection', 'score-multiplier', 'scoring', 'checkpoints', 'bumpers', 'speed-boost'],
  objectives: ['strongest'],
  defaults: {
    seed: 3301,
    gravity: 900,
    bounciness: 0.45,
    airDrag: 0,
    initialBalls: 4,
    ballRadius: 20,
    ballSpeed: 400,
    maxBalls: 8,
    ballCollisions: true,
    friction: 0.2,
    objectType: 'circle',
    difficulty: 'medium',
    skillTarget: 6,
    lanes: 3,
    mysteryPower: true,
    mythicChance: 0.4,
    startPower: 50,
    courseStyle: 'mixed',
    calcOrder: 'colour',
    sceneLocation: 'starting-line',
    sceneTitle: '',
    sceneLines: '',
  },
  fields: [
    num('skillTarget', 'Skills per competitor', 5, 8, 1, { restart: true, help: 'One skill per fork; bonus orbs can add one more' }),
    sel(
      'lanes',
      'Lanes per fork',
      [
        [2, '2 lanes'],
        [3, '3 lanes'],
      ],
      { restart: true },
    ),
    tog('mysteryPower', 'Mystery Power (hide power until the calculation)'),
    num('mythicChance', 'Mythical skill chance', 0, 1, 0.05, { restart: true }),
    num('startPower', 'Starting power', 1, 500, 1, { restart: true }),
    sel(
      'courseStyle',
      'Course pieces',
      [
        ['mixed', 'Mixed (ramps, pegs, bumpers)'],
        ['ramps', 'Mostly ramps'],
        ['pegs', 'Ramps and peg fields'],
      ],
      { restart: true },
    ),
    sel(
      'calcOrder',
      'Calculation order',
      [
        ['colour', 'Rex, Carlos, Robin, Joye'],
        ['arrival', 'Arrival order'],
      ],
      { restart: true },
    ),
    sel(
      'sceneLocation',
      'Pre-race scene',
      [
        ['none', 'None'],
        ['office', 'Office'],
        ['waiting-room', 'Waiting room'],
        ['starting-line', 'Starting line'],
      ],
      { restart: true, help: 'Plays the script below before the countdown (only when the script has lines)' },
    ),
    txt('sceneTitle', 'Scene sign (optional)', { restart: true, placeholder: 'e.g. VEX OFFICE', showIf: (v) => v.sceneLocation !== 'none' }),
    txt('sceneLines', 'Scene script (one line each, max 20)', {
      restart: true,
      multiline: true,
      placeholder: 'Rex: You are all going down.\nCarlos: After this race, tacos!\nRobin: Hi everyone!!\nJoye: Ciao, bella.\nNote: The race starts in 1 minute',
      help: 'Name: text (Rex, Carlos, Robin, Joye or Red, Blue, Green, Yellow). A line without a name is shown as a message note. The scene is part of the video length and the race keeps at least ~40 s of course: a full 20-line script needs a 150 s video; at 125 s about 8–10 lines fit, the rest is left out.',
      showIf: (v) => v.sceneLocation !== 'none',
    }),
  ],
  common: {
    initialBalls: { label: 'Competitors', min: 2, max: 4 },
    ballSpeed: { hidden: true },
    maxBalls: { hidden: true },
    ballRadius: { min: 14, max: 26 },
  },
  durationRange: [120, 180],
  durationFor(p) {
    // longer episodes collect more skills: 6 skills ≈ 125 s, 8 skills ≈ 180 s
    const t = Math.max(5, Math.min(8, Math.round(p.skillTarget)));
    const lo = t <= 5 ? 120 : t === 6 ? 120 : t === 7 ? 140 : 160;
    // a pre-race scene script needs room: at least 150 s (a full 20-line script)
    if (p.sceneLocation !== 'none' && (p.sceneLines ?? '').trim()) return [Math.max(150, lo), Math.max(150, lo) + 20];
    return [lo, lo + 20];
  },
  limits: { maxObjects: 8 },
  randomize({ rng, difficulty }) {
    const skillTarget = rng.pick([5, 6, 6, 6, 7, 8]);
    return {
      ...powerQuestDefinition.defaults,
      difficulty,
      // the whole cast (Rex, Carlos, Robin, Joye) most of the time
      initialBalls: rng.pick([4, 4, 4, 4, 3, 3]),
      skillTarget,
      lanes: rng.pick([3, 3, 2]),
      mythicChance: rng.pick([0.25, 0.4, 0.6]),
      startPower: rng.pick([50, 50, 40, 60, 100]),
      courseStyle: rng.pick(['mixed', 'mixed', 'ramps', 'pegs'] as const),
      calcOrder: rng.next() < 0.8 ? 'colour' : 'arrival',
      ballRadius: rng.int(18, 23),
      bounciness: Math.round((0.38 + rng.next() * 0.17) * 100) / 100,
    };
  },
  describe(p) {
    return {
      objective: 'strongest',
      primaryMechanic: 'collection',
      secondaryMechanics: ['score-multiplier', 'checkpoints', ...(p.courseStyle === 'ramps' ? [] : (['bumpers'] as const))],
      objectFamily: 'geometric',
      objectType: 'circle',
      environmentType: `branching-${p.lanes}-lane`,
      obstacles: [`forks-${p.skillTarget}`, `course-${p.courseStyle}`, p.mythicChance >= 0.5 ? 'mythic-likely' : 'mythic-rare'].sort(),
      difficulty: p.difficulty,
      progression: `zones-${p.calcOrder}`,
      countBucket: countBucket(p.initialBalls, 2, 4),
    };
  },
  validate(p) {
    const e: string[] = [];
    if (p.initialBalls < 2 || p.initialBalls > 4) e.push('2–4 competitors');
    if (p.skillTarget < 5 || p.skillTarget > 8) e.push('5–8 skills per competitor');
    if (p.lanes < 2 || p.lanes > 3) e.push('2–3 lanes per fork');
    if (p.startPower < 1) e.push('starting power must be at least 1');
    return e;
  },
  conceptName(p) {
    const style = p.courseStyle === 'ramps' ? 'Ramp' : p.courseStyle === 'pegs' ? 'Peg' : 'Gauntlet';
    return `${p.skillTarget}-Skill ${style} Power Quest`;
  },
  hooks(p) {
    return ['WHO ENDS UP THE STRONGEST?', 'PICK A BALL. WATCH ITS POWER GROW.', `${p.skillTarget} SKILLS. ONE CHAMPION.`, 'COMBOS OR CURSES? PICK YOUR HERO!'];
  },
};
