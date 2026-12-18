import { TOURNAMENT_ROUNDS, type TournamentRound } from '../../types/templateParams';

/** "race, escape,maze" → ['race', 'escape', 'maze'] (unknown names are dropped). */
export function parseRounds(seq: string): TournamentRound[] {
  return seq
    .split(',')
    .map((s) => s.trim() as TournamentRound)
    .filter((s) => TOURNAMENT_ROUNDS.includes(s));
}

// ---- round timing (shared by the simulation and the definition) ----
/** round announcement ("ROUND 1"); the first one waits for the pick-one countdown's GO! to clear */
export const INTRO = 2.6;
export const FIRST_INTRO = 3.1;
/** a round keeps running this long after its winner is decided (its own celebration) */
export const AFTER = 1.0;
/** round result card (winner, points, standings) between rounds */
export const RESULT = 2.8;
/** every round gets at least this much play time when the video is long enough */
export const MIN_ROUND = 30;
/** seconds of tournament (excluding the pick-one countdown and the ending hold) for n rounds of `rt` s */
export function tournamentLength(n: number, rt: number): number {
  return FIRST_INTRO + (n - 1) * INTRO + n * (rt + AFTER) + (n - 1) * RESULT;
}
