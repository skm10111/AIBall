/** Lifetime statistics from the race history (official results = power ranking; physical finish order is separate). */
import { CHAR_KEYS, type CharKey, type EpisodeRecord, type RaceOutcome } from '../types';

export interface CharStats {
  races: number;
  wins: number;
  seconds: number;
  thirds: number;
  podiums: number;
  lastPlaces: number;
  /** reached the arena first (physical finish) */
  firstFinishes: number;
  totalPower: number;
  highestPower: number;
  averagePower: number;
  legendary: number;
  /** current run of wins (0 = did not win the last race) */
  winStreak: number;
  /** current run of races without a win */
  lossStreak: number;
  /** current run of last places */
  lastStreak: number;
  bestWinStreak: number;
  /** official rank in the latest race (0 = did not race yet) */
  lastRank: number;
  lastPower: number;
}

export interface UniverseStats {
  episodes: number;
  chars: Record<CharKey, CharStats>;
  /** "a>b": races a finished ahead of b on power */
  h2h: Record<string, number>;
  last5: Array<{ number: number; winners: CharKey[]; ranking: RaceOutcome['powerRanking'] }>;
  highest: { who: CharKey; power: number; episode: number } | null;
  previous: EpisodeRecord | null;
  /** milestones already reached, newest last ("Rex: 5 wins") */
  milestones: string[];
}

export const WIN_MILESTONES = [1, 5, 10, 25, 50, 100, 250, 500];
export const EPISODE_MILESTONES = [10, 25, 50, 100, 250, 500];

function empty(): CharStats {
  return {
    races: 0,
    wins: 0,
    seconds: 0,
    thirds: 0,
    podiums: 0,
    lastPlaces: 0,
    firstFinishes: 0,
    totalPower: 0,
    highestPower: 0,
    averagePower: 0,
    legendary: 0,
    winStreak: 0,
    lossStreak: 0,
    lastStreak: 0,
    bestWinStreak: 0,
    lastRank: 0,
    lastPower: 0,
  };
}

const NAME: Record<CharKey, string> = { rex: 'Rex', carlos: 'Carlos', robin: 'Robin', joye: 'Joye' };

/** statistics after the given episodes (in any order; sorted by number) */
export function computeStats(history: readonly EpisodeRecord[]): UniverseStats {
  const eps = [...history].sort((a, b) => a.number - b.number);
  const chars = Object.fromEntries(CHAR_KEYS.map((k) => [k, empty()])) as Record<CharKey, CharStats>;
  const h2h: Record<string, number> = {};
  const milestones: string[] = [];
  let highest: UniverseStats['highest'] = null;
  for (const ep of eps) {
    const o = ep.outcome;
    const worst = Math.max(...o.powerRanking.map((r) => r.rank));
    for (const r of o.powerRanking) {
      const s = chars[r.who];
      s.races++;
      s.totalPower += r.power;
      s.highestPower = Math.max(s.highestPower, r.power);
      s.lastRank = r.rank;
      s.lastPower = r.power;
      s.legendary += o.legendary[r.who] ?? 0;
      const won = o.winners.includes(r.who);
      if (won) {
        s.wins++;
        s.winStreak++;
        s.lossStreak = 0;
        s.bestWinStreak = Math.max(s.bestWinStreak, s.winStreak);
        if (WIN_MILESTONES.includes(s.wins)) milestones.push(`${NAME[r.who]}: ${s.wins} ${s.wins === 1 ? 'win' : 'wins'} (episode ${ep.number})`);
      } else {
        s.winStreak = 0;
        s.lossStreak++;
      }
      if (r.rank === 2) s.seconds++;
      if (r.rank === 3) s.thirds++;
      if (r.rank <= 3) s.podiums++;
      if (r.rank === worst && o.powerRanking.length > 1 && !won) {
        s.lastPlaces++;
        s.lastStreak++;
      } else s.lastStreak = 0;
      if (!highest || r.power > highest.power) highest = { who: r.who, power: r.power, episode: ep.number };
      for (const q of o.powerRanking) if (q.who !== r.who && r.rank < q.rank) h2h[`${r.who}>${q.who}`] = (h2h[`${r.who}>${q.who}`] ?? 0) + 1;
    }
    if (o.firstFinisher) chars[o.firstFinisher].firstFinishes++;
    if (EPISODE_MILESTONES.includes(ep.number)) milestones.push(`Episode ${ep.number}`);
  }
  for (const k of CHAR_KEYS) chars[k].averagePower = chars[k].races ? Math.round(chars[k].totalPower / chars[k].races) : 0;
  return {
    episodes: eps.length,
    chars,
    h2h,
    last5: eps
      .slice(-5)
      .reverse()
      .map((e) => ({ number: e.number, winners: e.outcome.winners, ranking: e.outcome.powerRanking })),
    highest,
    previous: eps[eps.length - 1] ?? null,
    milestones,
  };
}

/** the next win milestone this character is exactly one win away from (null = none) */
export function nextMilestone(s: CharStats): number | null {
  return WIN_MILESTONES.find((m) => m === s.wins + 1 && m > 1) ?? null;
}

/** head-to-head as "3-2" from a's point of view */
export function h2hText(stats: UniverseStats, a: CharKey, b: CharKey): string {
  return `${stats.h2h[`${a}>${b}`] ?? 0}-${stats.h2h[`${b}>${a}`] ?? 0}`;
}

/** official rank of a character in an outcome (0 = not racing) */
export function rankIn(o: RaceOutcome, who: CharKey): number {
  return o.powerRanking.find((r) => r.who === who)?.rank ?? 0;
}
