/**
 * Multi-episode story arcs. An arc starts from something that actually happened (a promise, a losing run, a close
 * race to a milestone, a helping hand), moves one stage at a time when an episode features it or the results move
 * it, and ends only when its real completion condition is met: never forced, never by changing a race.
 * At most `maxActiveArcs` major arcs are active; extra ones wait as "planned".
 */
import type { CharacterProfile, CharKey, EpisodeScript, RaceOutcome } from '../types';
import { CHAR_KEYS } from '../types';
import { WIN_MILESTONES, type UniverseStats } from '../engine/stats';
import { rel } from './relationships';
import type { ArcType, CharacterPromise, MemoryProposals, MemoryState, StoryArc } from './types';

export const LIVE_ARC: ReadonlyArray<StoryArc['status']> = ['planned', 'active', 'paused'];

export interface ArcTemplate {
  stages: string[];
  objective: (n: string, o: string, t: number) => string;
  completion: string;
  developments: string[];
}

export const ARC_TEMPLATES: Record<Exclude<ArcType, 'custom'>, ArcTemplate> = {
  promise: {
    stages: ['promise made', 'trying again', 'almost there', 'promise kept'],
    objective: (n) => `${n} keeps the promise`,
    completion: 'Kept when a real result meets the promise (for example an official win).',
    developments: ['A near miss ("Almost!")', 'A friend helps', 'The promise is kept'],
  },
  'accept-defeat': {
    stages: ['making excuses', 'starting to doubt', 'acknowledging the others', 'back on top'],
    objective: (n) => `${n} learns to accept defeat`,
    completion: 'Ends when the character wins again.',
    developments: ['More excuses', 'Admits a rival was better', 'Wins again'],
  },
  'perfect-strategy': {
    stages: ['first attempt', 'adjusting the formula', 'one more try', 'it works'],
    objective: (n) => `${n} finds the perfect strategy`,
    completion: 'Ends when the character wins with the new strategy.',
    developments: ['A new attempt', 'An embarrassing result', 'A win'],
  },
  'defend-title': {
    stages: ['on top', 'under pressure', 'final push', 'defended'],
    objective: (n, _o, t) => `${n} defends the lead and reaches ${t} wins`,
    completion: 'Ends when the leader reaches the milestone, or loses the lead.',
    developments: ['A rival closes the gap', 'Another win', 'The milestone'],
  },
  'race-to': {
    stages: ['the race is on', 'neck and neck', 'one win away', 'decided'],
    objective: (n, o, t) => `${n} and ${o}: first to ${t} wins`,
    completion: 'Ends when one of them reaches the number of wins first.',
    developments: ['One pulls ahead', 'The other answers', 'Someone gets there'],
  },
  friendship: {
    stages: ['an unexpected helping hand', 'getting closer', 'returning the favour'],
    objective: (n, o) => `${o} and ${n}: an unexpected friendship`,
    completion: 'Ends when the friend who was helped helps back.',
    developments: ['They train together', 'A thank you', 'The favour is returned'],
  },
};

const live = (a: StoryArc) => LIVE_ARC.includes(a.status);

export function activeMajor(m: MemoryState): number {
  return m.arcs.filter((a) => a.status === 'active' && a.major).length;
}

/** a live arc of this type for the character (or pair), or one that ended recently (no instant repeats) */
function hasArc(m: MemoryState, type: ArcType, who: CharKey, other?: CharKey, episode = 0): boolean {
  if (episode && m.arcs.some((a) => a.type === type && a.character === who && a.resolvedEpisode && episode - a.resolvedEpisode < 15)) return true;
  return m.arcs.some(
    (a) =>
      live(a) &&
      a.type === type &&
      (a.character === who || (other !== undefined && a.supporting.includes(who))) &&
      (!other || a.supporting.includes(other) || a.character === other),
  );
}

export interface ArcContext {
  episode: number;
  draftId: string;
  memory: MemoryState;
  profiles: Record<CharKey, CharacterProfile>;
  before: UniverseStats;
  after: UniverseStats;
  script: EpisodeScript;
  outcome: RaceOutcome;
  /** promises kept by this result */
  fulfilled: CharacterPromise[];
  /** promises this episode makes (accepted or not: the arc follows the promise's acceptance) */
  newPromises: CharacterPromise[];
  /** reverse help this episode: [from, to] pairs (support, encourage, help) */
  helped: Array<[CharKey, CharKey]>;
  now: number;
}

function newArc(ctx: ArcContext, n: number, type: Exclude<ArcType, 'custom'>, who: CharKey, supporting: CharKey[], title: string, extra: Partial<StoryArc> = {}): StoryArc {
  const t = ARC_TEMPLATES[type];
  const nm = ctx.profiles[who].name;
  const on = supporting[0] ? ctx.profiles[supporting[0]].name : '';
  return {
    id: `arc-${String(ctx.episode).padStart(6, '0')}-${ctx.draftId.slice(0, 6)}-${n}`,
    type,
    title,
    character: who,
    supporting,
    startEpisode: ctx.episode,
    stage: 0,
    stages: [...t.stages],
    objective: t.objective(nm, on, extra.stats?.target ?? 0),
    memoryIds: [],
    promiseId: '',
    stats: {},
    developments: [...t.developments],
    completion: t.completion,
    lastReferenced: ctx.episode,
    status: 'active',
    resolvedEpisode: 0,
    outcome: '',
    major: true,
    createdAt: ctx.now,
    log: [{ episode: ctx.episode, note: 'Story arc begins.' }],
    ...extra,
  };
}

const nextMilestoneAbove = (wins: number) => WIN_MILESTONES.find((m) => m > wins && m >= 5) ?? 0;

/** how this episode moves the existing arcs, and which new arcs it starts */
export function arcProposals(ctx: ArcContext): Pick<MemoryProposals, 'newArcs' | 'arcUpdates'> {
  const { memory: m, after, before, outcome: o, script } = ctx;
  const P = ctx.profiles;
  const nm = (k: CharKey) => P[k].name;
  const updates: MemoryProposals['arcUpdates'] = [];
  const featured = script.memory?.arcId ?? '';
  const won = (k: CharKey) => o.winners.includes(k);
  // ---- existing arcs
  for (const a of m.arcs) {
    if (a.status !== 'active' && a.status !== 'planned') continue;
    const k = a.character;
    const last = a.stages.length - 1;
    const up = (stage: number, status: StoryArc['status'], note: string) => updates.push({ accept: true, id: a.id, stage: Math.min(last, Math.max(a.stage, stage)), status, note });
    switch (a.type) {
      case 'promise': {
        const p = m.promises.find((x) => x.id === a.promiseId);
        if (ctx.fulfilled.some((x) => x.id === a.promiseId)) up(last, 'resolved', `${nm(k)} kept the promise to ${p?.recipient ?? 'them'}.`);
        else if (p && !(p.status === 'pending' || p.status === 'in-progress')) up(a.stage, 'cancelled', `The promise was ${p.status}.`);
        else if (o.powerRanking.find((r) => r.who === k)?.rank === 2) up(2, a.status, `${nm(k)} finished second: almost.`);
        else if (featured === a.id || script.memory?.promiseId === a.promiseId) up(1, a.status, `${nm(k)} tried again.`);
        break;
      }
      case 'accept-defeat':
        if (won(k)) up(last, 'resolved', a.stage >= 2 ? `${nm(k)} accepted the losses and came back to win.` : `${nm(k)} won again before admitting anything.`);
        else if (featured === a.id || after.chars[k].lossStreak - (a.stats.startLoss ?? 0) >= 2 * (a.stage + 1))
          up(a.stage + 1 >= last ? last - 1 : a.stage + 1, a.status, `${nm(k)} lost again.`);
        break;
      case 'perfect-strategy':
        if (won(k) && (a.stats.attempts ?? 0) >= 1) up(last, 'resolved', `Strategy attempt ${a.stats.attempts} worked: ${nm(k)} won.`);
        else if (featured === a.id) up(Math.min(last - 1, a.stage + 1), a.status, `Attempt ${(a.stats.attempts ?? 0) + 1}.`);
        break;
      case 'defend-title': {
        const t = a.stats.target ?? 0;
        const rivalAhead = CHAR_KEYS.find((x) => x !== k && after.chars[x].wins >= after.chars[k].wins);
        if (t && after.chars[k].wins >= t) up(last, 'resolved', `${nm(k)} reached ${t} wins.`);
        else if (rivalAhead) up(last, 'resolved', `${nm(rivalAhead)} caught ${nm(k)}: the lead is gone.`);
        else if (won(k) || featured === a.id) up(Math.min(last - 1, a.stage + 1), a.status, `${nm(k)} now has ${after.chars[k].wins} wins.`);
        break;
      }
      case 'race-to': {
        const t = a.stats.target ?? 0;
        const b = a.supporting[0];
        const done = [k, b].filter((x) => x && after.chars[x].wins >= t);
        if (t && done.length) up(last, 'resolved', `${nm(done.find((x) => won(x)) ?? done[0])} reached ${t} wins first.`);
        else if (b && (won(k) || won(b))) {
          const gap = Math.min(t - after.chars[k].wins, t - after.chars[b].wins);
          up(gap <= 1 ? 2 : 1, a.status, `${nm(won(k) ? k : b)} won: ${after.chars[k].wins}-${after.chars[b].wins}.`);
        }
        break;
      }
      case 'friendship': {
        const helper = k;
        const helped = a.supporting[0];
        if (helped && ctx.helped.some(([from, to]) => from === helped && to === helper)) up(last, 'resolved', `${nm(helped)} returned the favour.`);
        else if (featured === a.id) up(1, a.status, 'They are getting closer.');
        break;
      }
      default:
        if (featured === a.id) up(a.stage + 1 >= last ? a.stage : a.stage + 1, a.status, 'The story continued.');
    }
  }
  // ---- new arcs
  const newArcs: MemoryProposals['newArcs'] = [];
  let n = 0;
  let free = m.settings.maxActiveArcs - activeMajor(m) + updates.filter((u) => u.status === 'resolved' || u.status === 'cancelled').length;
  const started = new Set<ArcType>();
  const push = (reason: string, a: StoryArc) => {
    // at most one new arc of a kind per episode
    if (started.has(a.type)) return;
    started.add(a.type);
    if (free <= 0) a.status = 'planned';
    else free--;
    newArcs.push({ accept: true, reason, arc: a });
  };
  for (const p of ctx.newPromises) {
    if (p.importance < 60 || p.status === 'fulfilled' || hasArc(m, 'promise', p.character)) continue;
    push('A promise was made', newArc(ctx, n++, 'promise', p.character, [], `${nm(p.character)}: the promise to ${p.recipient}`, { promiseId: p.id }));
  }
  for (const k of CHAR_KEYS) {
    const s = after.chars[k];
    // only a real contender (a past winning streak, or among the most wins) has a defeat to accept
    const contender = before.chars[k].bestWinStreak >= 2 || before.chars[k].wins >= Math.max(...CHAR_KEYS.map((x) => before.chars[x].wins)) - 1;
    if (s.lossStreak === 3 && before.chars[k].wins >= 1 && contender && !hasArc(m, 'accept-defeat', k, undefined, ctx.episode))
      push(`${nm(k)} has lost three in a row`, newArc(ctx, n++, 'accept-defeat', k, [], `${nm(k)}: learning to accept defeat`, { stats: { startLoss: 3 } }));
  }
  if (
    (script.category === 'experiment' || script.memory?.jokeId === 'joke-robin-calc') &&
    !won(script.focus) &&
    !hasArc(m, 'perfect-strategy', script.focus, undefined, ctx.episode)
  )
    push(
      `${nm(script.focus)}'s plan did not work`,
      newArc(ctx, n++, 'perfect-strategy', script.focus, [], `${nm(script.focus)}: the perfect strategy`, { stats: { attempts: 1 } }),
    );
  // the clear leader close to a milestone
  const byWins = [...CHAR_KEYS].sort((a, b) => after.chars[b].wins - after.chars[a].wins);
  const lead = byWins[0];
  const lw = after.chars[lead].wins;
  const target = nextMilestoneAbove(lw);
  if (lw >= 3 && target && target - lw <= 2 && lw - after.chars[byWins[1]].wins >= 2 && !hasArc(m, 'defend-title', lead, undefined, ctx.episode))
    push(`${nm(lead)} leads and is close to ${target} wins`, newArc(ctx, n++, 'defend-title', lead, [byWins[1]], `${nm(lead)}: defending the championship`, { stats: { target } }));
  // two rivals racing to the same milestone
  for (let i = 0; i < CHAR_KEYS.length; i++)
    for (let j = i + 1; j < CHAR_KEYS.length; j++) {
      const a = CHAR_KEYS[i];
      const b = CHAR_KEYS[j];
      const wa = after.chars[a].wins;
      const wb = after.chars[b].wins;
      const t = nextMilestoneAbove(Math.max(wa, wb));
      if (!t || t - Math.max(wa, wb) > 3 || Math.abs(wa - wb) > 1 || Math.min(wa, wb) < 2) continue;
      const rivals = P[a].rivals.includes(b) || P[b].rivals.includes(a) || rel(m, a, b).scores.rivalry >= 50;
      // one race at a time per character
      if (!rivals || m.arcs.some((x) => live(x) && x.type === 'race-to' && [x.character, ...x.supporting].some((c) => c === a || c === b))) continue;
      push(`${nm(a)} and ${nm(b)} are both close to ${t} wins`, newArc(ctx, n++, 'race-to', a, [b], `${nm(a)} vs ${nm(b)}: the race to ${t} wins`, { stats: { target: t } }));
    }
  // a helping hand between two characters who are not close friends yet
  for (const [from, to] of ctx.helped) {
    if (script.memory?.pairKind !== 'help' && script.memory?.pairKind !== 'encourage') break;
    if (rel(m, from, to).scores.friendship >= 75 || hasArc(m, 'friendship', from, to, ctx.episode)) continue;
    push(`${nm(from)} helped ${nm(to)}`, newArc(ctx, n++, 'friendship', from, [to], `${nm(from)} and ${nm(to)}: an unexpected friendship`));
    break;
  }
  return { newArcs, arcUpdates: updates };
}

/** activates planned arcs while there is room (after arcs end) */
export function promotePlanned(m: MemoryState): void {
  for (const a of m.arcs.filter((x) => x.status === 'planned').sort((x, y) => x.createdAt - y.createdAt)) {
    if (activeMajor(m) >= m.settings.maxActiveArcs) break;
    a.status = 'active';
  }
}
