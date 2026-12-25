import { TOURNAMENT_ROUNDS, type TournamentRound } from '../../types/templateParams';
import type { MechanicId } from '../../engine/mechanics/registry';
import { OBJECTIVE_HOOKS } from '../../engine/mechanics/registry';
import { countBucket, num, sel, tog, type TemplateDefinition } from '../../templates/types';
import { parseRounds, tournamentLength } from './rounds';

/** video seconds around the rounds: pick-one countdown (5 s) + ending hold (3.5 s) + margin */
const FRAME = 5 + 3.5 + 0.6;

const ROUND_LABEL: Record<TournamentRound, string> = {
  race: 'Race',
  escape: 'Escape',
  plinko: 'Plinko',
  survival: 'Survival',
  maze: 'Maze',
  collect: 'Black Hole',
  gravity: 'Gravity',
};
/** mini-games that hold up to 6 players (black hole and gravity take at most 4) */
const ROUNDS_FOR_SIX: readonly TournamentRound[] = ['race', 'escape', 'plinko', 'survival', 'maze'];
const ROUND_MECHANICS: Record<TournamentRound, MechanicId> = {
  race: 'checkpoints',
  escape: 'rotating-boundary',
  plinko: 'scoring',
  survival: 'arena-shrink',
  maze: 'teleport',
  collect: 'collection',
  gravity: 'gravity-switch',
};

export const tournamentDefinition: TemplateDefinition<'tournament'> = {
  id: 'tournament',
  name: 'Obstacle Tournament',
  short: 'Tournament',
  description: 'The same players compete across several mini-games for the championship',
  category: 'competition',
  legacy: false,
  objectTypes: ['circle'],
  environments: ['multi-round'],
  mechanics: ['scoring', 'elimination', 'checkpoints', 'arena-shrink', 'teleport', 'collection', 'gravity-switch'],
  objectives: ['champion'],
  defaults: {
    seed: 77,
    gravity: 900,
    bounciness: 0.7,
    airDrag: 0,
    initialBalls: 4,
    ballRadius: 18,
    ballSpeed: 400,
    maxBalls: 400,
    ballCollisions: true,
    friction: 0.2,
    objectType: 'circle',
    difficulty: 'medium',
    roundSequence: 'race,escape,survival',
    eliminate: true,
    pointsScheme: 'podium',
    roundTime: 34,
    format: 'points',
  },
  fields: [
    sel(
      'roundSequence',
      'Rounds',
      [
        ['race,escape,survival', 'Race → Escape → Survival'],
        ['plinko,maze,collect', 'Plinko → Maze → Black Hole'],
        ['race,plinko,gravity', 'Race → Plinko → Gravity'],
        ['escape,collect,survival', 'Escape → Black Hole → Survival'],
        ['maze,gravity,race,escape', 'Maze → Gravity → Race → Escape'],
        ['plinko,survival,collect,race', 'Plinko → Survival → Black Hole → Race'],
      ],
      { restart: true, help: 'Generated videos can use any order of the seven round types' },
    ),
    sel(
      'format',
      'Format',
      [
        ['points', 'Points (champion on points)'],
        ['knockout', 'Knockout (top of each round goes through)'],
        ['final', 'Points rounds + head-to-head final'],
      ],
      { restart: true },
    ),
    tog('eliminate', 'Eliminate last place after each round', { restart: true, showIf: (v) => (v.format ?? 'points') === 'points' }),
    sel('pointsScheme', 'Points', [
      ['podium', 'Podium (10 / 6 / 4 / 2)'],
      ['linear', 'Linear (players − rank)'],
      ['winner', 'Round wins only'],
    ]),
    num('roundTime', 'Round length', 15, 60, 1, { restart: true, unit: 's', help: 'Each round gets at least 30 s when the video is long enough' }),
  ],
  common: { initialBalls: { label: 'Players (more than 4: knockout only)', min: 2, max: 6 }, gravity: { hidden: true }, ballSpeed: { hidden: true } },
  durationRange: [80, 140],
  durationFor(p) {
    const n = Math.max(2, parseRounds(p.roundSequence).length);
    const rt = Math.max(30, Math.min(60, p.roundTime));
    return [Math.ceil(tournamentLength(n, rt) + FRAME), Math.ceil(tournamentLength(n, rt + 8) + FRAME)];
  },
  limits: { maxObjects: 400 },
  randomize({ rng, difficulty }) {
    // two or three rounds of at least 30 s each, in one of three formats
    const format = rng.pick(['points', 'knockout', 'knockout', 'final', 'final'] as const);
    const count = format === 'points' ? rng.pick([2, 2, 3]) : rng.pick([2, 3, 3]);
    const players = format === 'knockout' ? (count === 3 ? rng.pick([5, 6, 6]) : rng.pick([4, 4, 6])) : rng.pick([3, 4, 4]);
    const pool = [...TOURNAMENT_ROUNDS];
    const rounds: TournamentRound[] = [];
    while (rounds.length < count) {
      // rounds with more than 4 players only use mini-games that hold 6
      const active = format === 'knockout' && rounds.length > 0 ? Math.max(2, Math.round(players - ((players - 2) * rounds.length) / (count - 1))) : players;
      const fits = pool.filter((r) => active <= 4 || ROUNDS_FOR_SIX.includes(r));
      const pick = fits[rng.int(0, fits.length)];
      pool.splice(pool.indexOf(pick), 1);
      rounds.push(pick);
    }
    return {
      ...tournamentDefinition.defaults,
      difficulty,
      format,
      initialBalls: players,
      roundSequence: rounds.join(','),
      eliminate: format === 'points' && players >= 3 && rng.next() < 0.6,
      pointsScheme: rng.pick(['podium', 'podium', 'linear', 'winner'] as const),
      roundTime: rng.int(30, 39),
    };
  },
  describe(p) {
    const rounds = parseRounds(p.roundSequence);
    const mech = [...new Set(rounds.map((r) => ROUND_MECHANICS[r]))];
    if (p.eliminate || (p.format ?? 'points') !== 'points') mech.push('elimination');
    return {
      objective: 'champion',
      primaryMechanic: 'scoring',
      secondaryMechanics: mech,
      objectFamily: 'geometric',
      objectType: 'circle',
      environmentType: `rounds-${rounds.join('-')}`,
      obstacles: rounds.map((r) => `round-${r}`).sort(),
      difficulty: p.difficulty,
      progression: (p.format ?? 'points') === 'points' ? 'rounds' : `rounds-${p.format}`,
      countBucket: countBucket(p.initialBalls, 2, 4),
    };
  },
  validate(p) {
    const e: string[] = [];
    const rounds = parseRounds(p.roundSequence);
    if (rounds.length < 2) e.push('at least two rounds');
    if (rounds.length > 5) e.push('at most five rounds');
    if (new Set(rounds).size !== rounds.length) e.push('each round type once');
    const ko = (p.format ?? 'points') === 'knockout';
    if (p.initialBalls < 2 || p.initialBalls > (ko ? 6 : 4)) e.push(ko ? '2–6 players' : '2–4 players');
    if (ko && p.initialBalls > 4 && rounds[0] && !ROUNDS_FOR_SIX.includes(rounds[0])) e.push('the first knockout round must hold every player');
    if (p.roundTime < 8 || p.roundTime > 60) e.push('round length must be 8–60 s');
    return e;
  },
  conceptName(p) {
    const rounds = parseRounds(p.roundSequence);
    const kind = p.format === 'knockout' ? 'Knockout' : p.format === 'final' ? 'Final-Showdown' : 'Round';
    return `${rounds.length}-${kind} ${rounds.map((r) => ROUND_LABEL[r]).join(' · ')} Cup`;
  },
  hooks(p) {
    const n = parseRounds(p.roundSequence).length;
    if (p.format === 'knockout') return [`${p.initialBalls} ENTER. ONLY 1 WINS.`, 'LOSE ONCE AND YOU ARE OUT!', `${p.initialBalls} players, ${n} rounds — who survives?`];
    if (p.format === 'final') return ['WHO MAKES THE FINAL?', 'TOP 2 MEET IN THE FINAL!', `${p.initialBalls} players, ${n} rounds — who wins?`];
    return [...OBJECTIVE_HOOKS.champion, `${p.initialBalls} players, ${n} rounds — who wins?`];
  },
};
