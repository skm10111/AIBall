import type { CinemaSettings } from '../../types/settings';
import type { PresentationPlan } from '../../types/presentation';
import type { TemplateCapabilities } from './capabilities';

/**
 * Entertainment score: an explainable estimate of how watchable a planned video is, from what really
 * happens in it (the presentation plan's statistics). It is a heuristic for ranking and rejecting weak
 * concepts — not a prediction of views or retention.
 *
 * Every dimension is 0–100 with a one-line explanation. Hard failures make a concept unusable whatever
 * its score; soft concerns are reported but do not reject on their own.
 */

export const SCORE_DIMENSIONS = ['hook', 'pacing', 'variety', 'competition', 'progression', 'finish', 'readability', 'technical'] as const;
export type ScoreDimension = (typeof SCORE_DIMENSIONS)[number];

const WEIGHTS: Record<ScoreDimension, number> = {
  hook: 0.16,
  pacing: 0.2,
  variety: 0.1,
  competition: 0.14,
  progression: 0.1,
  finish: 0.14,
  readability: 0.06,
  technical: 0.1,
};

export interface EntertainmentReport {
  /** weighted 0–100 */
  score: number;
  breakdown: Record<ScoreDimension, number>;
  /** one line per dimension: why it scored what it did */
  explain: Record<ScoreDimension, string>;
  /** dimensions that do not apply to the template (excluded from the weighted score) */
  skipped: ScoreDimension[];
  hard: string[];
  concerns: string[];
}

export interface ScoreInput {
  plan: PresentationPlan;
  caps: TemplateCapabilities;
  cinema: CinemaSettings;
  /** requested simulation duration (s) */
  duration: number;
  competitors: number;
  /** average physics step cost (ms); optional */
  stepMs?: number;
  /** deepest overlap seen (× radius); optional */
  maxOverlap?: number;
}

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
/** 100 at or below `good`, 0 at or above `bad`, linear between */
const falloff = (v: number, good: number, bad: number) => clamp(((bad - v) / (bad - good)) * 100);

export function scoreEntertainment(input: ScoreInput): EntertainmentReport {
  const { plan, caps, cinema, duration } = input;
  const st = plan.stats;
  const competitive = caps.kind !== 'objective' && input.competitors >= 2;
  const resolved = plan.resultTime >= 0;
  const hard: string[] = [];
  const concerns: string[] = [];
  const b = {} as Record<ScoreDimension, number>;
  const ex = {} as Record<ScoreDimension, string>;
  const skipped: ScoreDimension[] = [];

  // hook: the action starts fast and something happens right away
  const introScore = falloff(st.introSeconds, 2.2, 5);
  const firstScore = st.firstMoment < 0 ? 0 : falloff(st.firstMoment, 1.5, 6);
  b.hook = clamp(introScore * 0.45 + firstScore * 0.55);
  ex.hook = `action starts at ${st.introSeconds.toFixed(1)} s, first moment ${st.firstMoment < 0 ? 'never' : `${st.firstMoment.toFixed(1)} s later`}`;
  if (st.firstMoment < 0 || st.firstMoment > 6) hard.push('Nothing happens in the first 6 seconds of the action (weak hook)');
  else if (st.firstMoment > 3) concerns.push(`Slow first moment (${st.firstMoment.toFixed(1)} s after the start)`);
  if (st.introSeconds > 3.5) concerns.push(`Long intro (${st.introSeconds.toFixed(1)} s before the action)`);

  // pacing: no long dead stretches, moments spread through the video
  b.pacing = clamp(falloff(st.longestQuiet, 4, 11) * 0.6 + st.coverage * 100 * 0.4);
  ex.pacing = `longest quiet stretch ${st.longestQuiet.toFixed(1)} s, ${Math.round(st.coverage * 100)}% of 5-s blocks have a moment, ${st.eventRate.toFixed(1)} moments / 10 s`;
  if (st.longestQuiet > 12) hard.push(`Dead stretch of ${st.longestQuiet.toFixed(1)} s with nothing happening`);
  else if (st.longestQuiet > 6) concerns.push(`Quiet stretch of ${st.longestQuiet.toFixed(1)} s`);

  // variety: different kinds of moments
  const types = st.eventTypes.filter((t) => t !== 'winner');
  b.variety = competitive ? clamp(types.length * 18 + Math.min(20, st.eventRate * 4)) : clamp(40 + types.length * 15 + Math.min(40, st.eventRate * 8));
  ex.variety = `${types.length} kinds of moments${types.length ? ` (${types.join(', ')})` : ''}`;
  if (types.length <= 1 && competitive) concerns.push('Little variety: almost only one kind of moment');
  if ((st.repeatedHeadline ?? 0) >= 3) {
    b.variety = clamp(b.variety - 15);
    const top = [...new Set(plan.announcements.map((a) => a.text))].find((t) => plan.announcements.filter((a) => a.text === t).length === st.repeatedHeadline);
    concerns.push(`Repetitive: "${top}" is shown ${st.repeatedHeadline} times`);
  }

  // competition: lead changes, overtakes, comebacks
  if (competitive) {
    const lc = st.leadChanges;
    b.competition = clamp((lc === 0 ? 20 : lc === 1 ? 50 : lc === 2 ? 70 : 88) + Math.min(8, st.overtakes / 3) + Math.min(6, st.comebacks * 2));
    ex.competition = `${lc} lead changes, ${st.overtakes} overtakes, ${st.comebacks} comebacks`;
    if (lc === 0) concerns.push('No lead change: the winner leads from start to finish');
  } else {
    skipped.push('competition');
    b.competition = 0;
    ex.competition = 'not a competition';
  }

  // progression: there is visible progress through the whole video
  b.progression = clamp(st.coverage * 100 * (resolved ? 1 : 0.6));
  ex.progression = `${Math.round(st.coverage * 100)}% of the action has visible progress${resolved ? '' : ', never resolves'}`;

  // finish
  if (!resolved) {
    b.finish = 0;
    ex.finish = 'the objective is not resolved';
    hard.push('The objective is not resolved before the video ends');
  } else if (competitive && caps.closeFinish) {
    const close = plan.closeFinish?.detected;
    const stretch = st.eventTypes.includes('final-stretch');
    b.finish = close ? (st.closeFramed === false ? 55 : 100) : stretch ? 72 : 60;
    if (close && st.closeFramed === false) concerns.push('Close finish: a leader is outside the camera view at the crossing');
    ex.finish = close
      ? `close finish (${plan.closeFinish!.timeGap.toFixed(2)} s gap)${plan.closeFinish!.way === 3 ? ', three-way' : ''}`
      : `decisive finish (${plan.closeFinish ? plan.closeFinish.timeGap.toFixed(1) : '?'} s gap)${stretch ? ' after a final stretch' : ''}`;
  } else {
    b.finish = competitive ? 75 : 80;
    ex.finish = competitive ? `winner decided at ${plan.resultTime.toFixed(1)} s` : `objective resolved at ${plan.resultTime.toFixed(1)} s`;
  }

  // readability: not too much on screen, racers big enough to follow
  let read = 100;
  const notes: string[] = [];
  const perMin = (st.announcements / Math.max(10, st.actionSeconds > 0 ? st.actionSeconds : plan.finalDuration)) * 60;
  if (perMin > 14) {
    read -= 30;
    notes.push(`${perMin.toFixed(0)} announcements / min`);
  }
  if (input.competitors > 8 && cinema.leaderboard === 'full') {
    read -= 20;
    notes.push('full leaderboard with many racers');
  }
  if (competitive && cinema.ballScale < 1.1 && !cinema.dynamicCamera) {
    read -= 12;
    notes.push('small racers, no camera');
  }
  // mobile-first: competitors must be big enough to follow on a phone
  if (competitive && (st.racerPx ?? 0) > 0) {
    const px = st.racerPx ?? 0;
    if (px < 9) {
      read -= 40;
      hard.push(`Competitors too small to follow on a phone (≈${px.toFixed(0)} px radius)`);
    } else if (px < 14) {
      read -= 20;
      notes.push(`small competitors (≈${px.toFixed(0)} px)`);
      concerns.push(`Small competitors on a phone (≈${px.toFixed(0)} px radius)`);
    }
  }
  if ((st.camMotion ?? 0) > 1.2) {
    read -= 15;
    notes.push(`busy camera (${st.camMotion} screens/s)`);
    concerns.push(`Excessive camera movement (${st.camMotion} screen widths per second)`);
  }
  const long = plan.announcements.find((a) => a.text.length > 26);
  if (long) concerns.push(`Long headline may shrink below readable size: "${long.text}"`);
  // misleading: close-finish messages without a measured close finish
  if (!plan.closeFinish?.detected && plan.announcements.some((a) => a.kind === 'finish' || /PHOTO FINISH|NECK AND NECK|TOO CLOSE/.test(a.text)))
    hard.push('Close-finish announcement without a measured close finish (misleading)');
  b.readability = clamp(read);
  ex.readability = notes.length ? notes.join(', ') : 'clean screen';

  // technical: smooth to render, no deep overlaps, the video has the expected length
  let tech = 100;
  const tnotes: string[] = [];
  if (input.stepMs !== undefined && input.stepMs > 4) {
    tech -= input.stepMs > 8 ? 60 : 20;
    tnotes.push(`${input.stepMs.toFixed(1)} ms / step`);
  }
  if (input.maxOverlap !== undefined && input.maxOverlap > 1.5) {
    tech -= 20;
    tnotes.push(`overlaps ${input.maxOverlap.toFixed(1)}× radius`);
  }
  if (resolved && plan.finalDuration < duration * 0.55) {
    tech -= 25;
    tnotes.push(`ends at ${plan.finalDuration.toFixed(0)} s of ${duration} s`);
    concerns.push(`Much shorter than requested (${plan.finalDuration.toFixed(0)} s of ${duration} s)`);
  }
  b.technical = clamp(tech);
  ex.technical = tnotes.length ? tnotes.join(', ') : `final length ${plan.finalDuration.toFixed(1)} s`;

  let sum = 0;
  let wsum = 0;
  for (const d of SCORE_DIMENSIONS) {
    if (skipped.includes(d)) continue;
    sum += b[d] * WEIGHTS[d];
    wsum += WEIGHTS[d];
  }
  return { score: clamp(sum / wsum), breakdown: b, explain: ex, skipped, hard, concerns };
}
