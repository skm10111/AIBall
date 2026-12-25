/**
 * How exciting a finished race is to watch. Several real races are simulated and the most exciting one becomes the
 * episode. Nothing here looks at WHO wins: only at how close it was, whether the lead changed late, whether the fastest
 * ball lost, and how much happened on the way.
 */
import type { RaceOutcome } from '../types';

export interface DramaFacts {
  outcome: Pick<RaceOutcome, 'powerRanking' | 'winners' | 'firstFinisher' | 'events' | 'videoSeconds'>;
  /** the final calculation: how often the single leader changed, and how late the last change came (0–1) */
  leadChanges: number;
  lastChange: number;
  /** the short format: a race that drags costs more, and sooner */
  sprint?: boolean;
  /** …and how far apart the first two crossed the line (seconds) */
  margin?: number;
  /** …and how often the lead changed on the way */
  swaps?: number;
  /** …and how long before the finish it changed for the last time (seconds) */
  lastSwap?: number;
  /** balls that got stuck and had to be put in the finish: never shown if there is any other race */
  forced?: number;
}

/** a video longer than this gets boring */
const LONG = 72;
const LONG_SPRINT = 19.5;

export function drama(f: DramaFacts): number {
  const [a, b] = f.outcome.powerRanking;
  const gap = a && b && a.power > 0 ? Math.max(0, (a.power - b.power) / a.power) : 1;
  // a clear winner is fine, a shared win is not a payoff
  let score = 45 * Math.max(0, 1 - gap / 0.6);
  if (f.outcome.winners.length !== 1) score -= 25;
  score += Math.min(3, f.leadChanges) * 6 + (f.leadChanges ? 22 * f.lastChange : 0);
  if (f.outcome.firstFinisher && !f.outcome.winners.includes(f.outcome.firstFinisher)) score += 15;
  if (f.margin !== undefined) score += 30 * Math.max(0, 1 - f.margin / 0.9) + 20 * Math.max(0, 1 - f.margin / 0.3);
  // decided at the last moment: nobody leaves before that
  if (f.lastSwap !== undefined) score += 40 * Math.max(0, 1 - f.lastSwap / 2.5);
  score += Math.min(4, f.swaps ?? 0) * 12;
  score += Math.min(4, f.outcome.events.length) * 3;
  score -= f.sprint ? Math.max(0, f.outcome.videoSeconds - LONG_SPRINT) * 5 : Math.max(0, f.outcome.videoSeconds - LONG) * 1.5;
  score -= 200 * (f.forced ?? 0);
  return Math.round(score * 10) / 10;
}

/** lead changes of the final calculation from the leaders after every slot */
export function leadStory(leaders: readonly (readonly number[])[]): { leadChanges: number; lastChange: number } {
  let leadChanges = 0;
  let lastChange = 0;
  let cur = -1;
  leaders.forEach((l, k) => {
    if (l.length !== 1) return;
    if (cur >= 0 && l[0] !== cur) {
      leadChanges++;
      lastChange = leaders.length > 1 ? k / (leaders.length - 1) : 1;
    }
    cur = l[0];
  });
  return { leadChanges, lastChange };
}
