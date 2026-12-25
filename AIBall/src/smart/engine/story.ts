/**
 * The story engine: picks what this episode's opening is about (from the history, statistics, the pending
 * cliffhanger, birthdays, scheduled events and the profiles) and writes a 3–5 line conversation of 10–15 s that ends
 * on a hook question. Free and offline: everything comes from the dialogue library.
 *
 * Priority (configurable weights): cliffhanger > promise > story arc > milestone > birthday / scheduled > rivalry /
 * streak > recent results > memory callback > relationship > personal / running joke > comedy. Weighted, not strict:
 * relevance, freshness and importance scale each candidate. The previous episode's category is never repeated, and
 * personal events have a cooldown. With a character memory (memory/select.ts) the story can also continue a promise,
 * an arc, a running joke or recall an older episode; one main theme, plus at most one related supporting promise.
 */
import { HOOK_SECONDS, sceneLineSeconds, sceneSeconds, timeScene } from '../../simulations/power-quest/scene';
import { entry, personalEvents } from '../library';
import { ASKS } from '../library/bets';
import { HOOKS } from '../library/lines';
import { MEMORY_HOOKS } from '../memory/lines';
import { relationshipWeight } from '../memory/relationships';
import { addSupportingTheme, audienceBoost, cliffCandidate, memoryCandidates } from '../memory/select';
import { emptyRefs, type MemoryState, type ScriptMemoryRefs } from '../memory/types';
import {
  CHAR_KEYS,
  EMOTION_ACTION,
  EMOTION_MOOD,
  type CharacterProfile,
  type CharKey,
  type Cliffhanger,
  type DialogueUsage,
  type Emotion,
  type EpisodeRecord,
  type EpisodeScript,
  type LineSound,
  type ScriptLine,
  type SmartSettings,
  type StoryCategory,
} from '../types';
import { pickAny, pickLine, type PickContext, type Picked } from './dialogue';
import { computeStats, h2hText, nextMilestone, rankIn, type UniverseStats } from './stats';
import { exposureBoost, exposureStats } from './exposure';
import { TOPICS, type Topic } from '../voices';
import { addLineSounds } from './sfx';
import { activeThread, addressed, betMood, isThreadLine, pickBet, threadHook, threadOpening } from './thread';
import { hashString, resolve, sharesPhrase, similarity, SIMILAR, StoryRng, type Vars } from './text';

/** the scene's opening pause in Smart mode: a character is on screen from the first frame */
export const SMART_OPENING = 0.15;
export const STORY_MIN_SECONDS = 10;
export const STORY_MAX_SECONDS = 17;
export const STORY_MIN_LINES = 3;
export const STORY_MAX_LINES = 5;

export type Tier = keyof SmartSettings['weights'];

export interface StoryInput {
  /** episode number being written */
  episode: number;
  history: readonly EpisodeRecord[];
  profiles: Record<CharKey, CharacterProfile>;
  usage: DialogueUsage;
  settings: SmartSettings;
  /** the pending cliffhanger to continue (null = none) */
  cliffhanger: Cliffhanger | null;
  /** today, YYYY-MM-DD (birthdays and scheduled events) */
  date: string;
  seed: number;
  /** force a category (regenerate with a chosen story); ignored when it does not apply */
  category?: StoryCategory;
  /** the character universe (memories, promises, arcs, relationships, jokes); absent = race history only */
  memory?: MemoryState;
  /** share of voiced episodes built on a bet (default BET_SHARE) */
  betShare?: number;
}

export interface Candidate {
  category: StoryCategory;
  tier: Tier;
  focus: CharKey;
  /** opener slot in the library ('' = scripted lines) */
  slot: string;
  vars: Vars;
  /** preferred responder and how they respond */
  responder?: CharKey;
  kinds: string[];
  event?: string;
  cliff?: Cliffhanger;
  facts: Record<string, string | number>;
  /** who speaks first when it is not the focus character (someone encouraging the focus) */
  opener?: CharKey;
  /** ready-made first lines (running jokes, hand-made events) */
  scripted?: Array<{ speaker: CharKey; text: string; emotion: Emotion; id: string }>;
  /** fixed hook text, or a key into the memory hooks */
  hook?: string;
  hookKey?: string;
  stakes?: string;
  /** what the story uses from the character memory */
  refs?: Partial<ScriptMemoryRefs>;
  /** relevance × freshness × importance (1 = normal) */
  weight?: number;
  /** chosen by hand for this episode */
  forced?: boolean;
}

const PERSONAL: StoryCategory[] = ['family', 'pet', 'commitment', 'experiment', 'lucky-charm', 'accessory', 'power-discovery', 'mystery'];
const COMEDY: StoryCategory[] = ['misunderstanding', 'food', 'friendly'];

/** how the responder answers, by story */
const RESPONSE_KINDS: Partial<Record<StoryCategory, string[]>> = {
  'season-opener': ['tease', 'joke'],
  'previous-winner': ['tease', 'doubt'],
  revenge: ['rival', 'tease'],
  'second-place': ['tease', 'support'],
  'third-place': ['doubt', 'support'],
  'last-place': ['joke', 'support', 'doubt'],
  'win-streak': ['tease', 'doubt'],
  'loss-streak': ['support', 'doubt'],
  milestone: ['tease', 'doubt'],
  underdog: ['doubt', 'support'],
  rivalry: ['rival'],
  friendly: ['joke', 'tease'],
  birthday: ['support'],
  family: ['support', 'joke'],
  pet: ['support', 'joke'],
  commitment: ['doubt', 'support'],
  misunderstanding: ['joke'],
  food: ['joke', 'doubt'],
  experiment: ['doubt', 'joke'],
  'lucky-charm': ['doubt', 'joke'],
  accessory: ['tease', 'joke'],
  'power-discovery': ['doubt'],
  mystery: ['doubt', 'joke'],
  promise: ['support', 'tease', 'doubt'],
  memory: ['joke', 'support', 'tease'],
  relationship: ['thanks'],
  'running-joke': ['joke'],
  'story-arc': ['tease', 'support'],
};

const name = (profiles: Record<CharKey, CharacterProfile>, k: CharKey) => profiles[k].name;

/** every story that applies to this episode */
export function storyCandidates(inp: StoryInput, stats: UniverseStats = computeStats(inp.history)): Candidate[] {
  const out: Candidate[] = [];
  const P = inp.profiles;
  const prev = stats.previous;
  const nm = (k: CharKey) => name(P, k);
  const base = (focus: CharKey): Vars => ({ focus: nm(focus), episode: inp.episode });
  const usage = inp.usage.episodes;
  const eventUsedWithin = (ev: string, n: number) => usage.some((u) => u.event === ev && inp.episode - u.episode <= n);

  if (!prev) {
    for (const k of CHAR_KEYS)
      out.push({ category: 'season-opener', tier: 'recent', focus: k, slot: 'open.season-opener', vars: base(k), kinds: RESPONSE_KINDS['season-opener']!, facts: {} });
    // the first episode is a season opener, unless an event was written for it by hand
    out.push(...memoryCandidates(inp, stats).filter((c) => c.forced || c.tier === 'special'));
    return out;
  }
  const prevWinner = prev.outcome.winners[0];
  // ---- the pending cliffhanger: continue it (its category decides the story; the question becomes the hook)
  const cl = inp.cliffhanger;
  const memCliff = cl && cl.status !== 'consumed' && cl.status !== 'cancelled' ? cliffCandidate(inp, stats, cl) : null;
  if (memCliff) out.push(memCliff);
  else if (cl && cl.status !== 'consumed' && cl.status !== 'cancelled' && cl.chars.length) {
    const focus = cl.chars[0];
    const cat = cl.category;
    const s = stats.chars[focus];
    const slot =
      cat === 'previous-winner' || cat === 'second-place' || cat === 'third-place' || cat === 'last-place' ? `hist.prev-${Math.min(4, Math.max(1, s.lastRank))}` : `open.${cat}`;
    out.push({
      category: cat,
      tier: 'cliffhanger',
      focus,
      slot,
      vars: { ...base(focus), ...storyVars(stats, P, focus, cl.chars[1]) },
      responder: cl.chars[1],
      kinds: RESPONSE_KINDS[cat] ?? ['tease'],
      cliff: cl,
      facts: { ...cl.stats },
    });
  }
  for (const k of CHAR_KEYS) {
    const s = stats.chars[k];
    const vars = { ...base(k), ...storyVars(stats, P, k) };
    const m = nextMilestone(s);
    if (m) out.push({ category: 'milestone', tier: 'milestone', focus: k, slot: 'open.milestone', vars, kinds: RESPONSE_KINDS.milestone!, facts: { wins: s.wins, milestone: m } });
    if (s.winStreak >= 2)
      out.push({ category: 'win-streak', tier: 'rivalry', focus: k, slot: 'open.win-streak', vars, kinds: RESPONSE_KINDS['win-streak']!, facts: { streak: s.winStreak } });
    if (s.lossStreak >= 3)
      out.push({ category: 'loss-streak', tier: 'rivalry', focus: k, slot: 'open.loss-streak', vars, kinds: RESPONSE_KINDS['loss-streak']!, facts: { losses: s.lossStreak } });
    // birthday (once a year)
    const year = inp.date.slice(0, 4);
    if (P[k].birthday && inp.date.slice(5) === P[k].birthday && !usage.some((u) => u.event === `birthday:${k}:${year}`))
      out.push({
        category: 'birthday',
        tier: 'special',
        focus: k,
        slot: 'open.birthday',
        vars,
        kinds: ['support'],
        event: `birthday:${k}:${year}`,
        facts: { birthday: P[k].birthday },
      });
    // rivalry: a close head-to-head with a listed rival
    for (const r of P[k].rivals) {
      if (r === k) continue;
      const a = stats.h2h[`${k}>${r}`] ?? 0;
      const b = stats.h2h[`${r}>${k}`] ?? 0;
      if (a + b >= 2 && Math.abs(a - b) <= 1)
        out.push({
          category: 'rivalry',
          tier: 'rivalry',
          focus: k,
          slot: 'open.rivalry',
          vars: { ...vars, ...storyVars(stats, P, k, r) },
          responder: r,
          kinds: ['rival'],
          facts: { [`${k}>${r}`]: a, [`${r}>${k}`]: b },
        });
    }
  }
  // ---- recent results
  for (const r of prev.outcome.powerRanking) {
    const k = r.who;
    const vars = { ...base(k), ...storyVars(stats, P, k) };
    const sit = Math.min(4, r.rank);
    const cat: StoryCategory = prev.outcome.winners.includes(k) ? 'previous-winner' : sit === 2 ? 'second-place' : sit === 3 ? 'third-place' : 'last-place';
    out.push({
      category: cat,
      tier: 'recent',
      focus: k,
      slot: `hist.prev-${prev.outcome.winners.includes(k) ? 1 : sit}`,
      vars,
      kinds: RESPONSE_KINDS[cat]!,
      facts: { lastRank: r.rank },
    });
    if (!prev.outcome.winners.includes(k) && r.rank === 2 && prevWinner) {
      out.push({ category: 'revenge', tier: 'recent', focus: k, slot: 'open.revenge', vars, responder: prevWinner, kinds: RESPONSE_KINDS.revenge!, facts: { lastRank: r.rank } });
      // lost by a small, real margin: the runner-up quotes it ("Twenty power, Rex. That's all that saved you.")
      const wp = prev.outcome.powerRanking.find((x) => x.who === prevWinner)?.power ?? 0;
      const margin = wp - r.power;
      if (margin > 0 && margin <= Math.max(60, wp * 0.12))
        out.push({
          category: 'revenge',
          tier: 'recent',
          focus: k,
          slot: 'open.revenge-margin',
          vars: { ...vars, margin },
          responder: prevWinner,
          kinds: ['rival', 'tease'],
          weight: 2.5,
          hook: 'Just {margin} power. Can {focus} get revenge?',
          facts: { lastRank: r.rank, margin },
        });
    }
  }
  // underdog: fewest wins after a few races, and no win last time
  if (stats.episodes >= 5) {
    const min = Math.min(...CHAR_KEYS.map((k) => stats.chars[k].wins));
    for (const k of CHAR_KEYS)
      if (stats.chars[k].wins === min && !prev.outcome.winners.includes(k))
        out.push({
          category: 'underdog',
          tier: 'recent',
          focus: k,
          slot: 'open.underdog',
          vars: { ...base(k), ...storyVars(stats, P, k) },
          kinds: RESPONSE_KINDS.underdog!,
          facts: { wins: min },
        });
  }
  // ---- scheduled events (settings) and personal / comedy events (rare, with a cooldown)
  const events = personalEvents();
  for (const sch of inp.settings.scheduled) {
    if (!(sch.episode === inp.episode || (sch.date && sch.date === inp.date))) continue;
    const ev = events.find((e) => e.id === sch.eventId);
    if (ev)
      out.push({
        category: ev.category,
        tier: 'special',
        focus: ev.owner,
        slot: `open.${ev.category}`,
        vars: { ...base(ev.owner), ...storyVars(stats, P, ev.owner) },
        kinds: RESPONSE_KINDS[ev.category] ?? ['support'],
        event: ev.id,
        facts: { scheduled: 1 },
      });
  }
  for (const ev of events) {
    if (eventUsedWithin(ev.id, inp.settings.eventCooldown)) continue;
    const tier: Tier = COMEDY.includes(ev.category) ? 'comedy' : 'personal';
    if (!PERSONAL.includes(ev.category) && !COMEDY.includes(ev.category)) continue;
    out.push({
      category: ev.category,
      tier,
      focus: ev.owner,
      slot: `open.${ev.category}`,
      vars: { ...base(ev.owner), ...storyVars(stats, P, ev.owner) },
      kinds: RESPONSE_KINDS[ev.category] ?? ['joke'],
      event: ev.id,
      facts: {},
    });
  }
  for (const k of CHAR_KEYS)
    out.push({ category: 'friendly', tier: 'comedy', focus: k, slot: 'open.friendly', vars: { ...base(k), ...storyVars(stats, P, k) }, kinds: ['joke', 'tease'], facts: {} });
  // ---- the character memory: promises, arcs, callbacks, relationships, running jokes, hand-made events
  out.push(...memoryCandidates(inp, stats));
  audienceBoost(out, inp.memory);
  return out;
}

/** names and numbers the story lines may use */
function storyVars(stats: UniverseStats, P: Record<CharKey, CharacterProfile>, focus: CharKey, rival?: CharKey): Vars {
  const s = stats.chars[focus];
  const prev = stats.previous;
  const winner = prev ? (prev.outcome.winners.find((w) => w !== focus) ?? prev.outcome.winners[0]) : undefined;
  const rv = rival ?? P[focus].rivals.find((r) => r !== focus);
  return {
    winner: winner ? P[winner].name : null,
    rival: rv ? P[rv].name : null,
    h2h: rv ? h2hText(stats, focus, rv) : null,
    streak: s.winStreak >= 1 ? s.winStreak : null,
    next: s.winStreak >= 1 ? s.winStreak + 1 : null,
    losses: s.lossStreak >= 1 ? s.lossStreak : null,
    milestone: nextMilestone(s),
    wins: s.wins,
  };
}

/** picks one story: weighted by tier (weights^1.5, so the priority order holds most of the time), never the previous category */
export function chooseStory(cands: Candidate[], inp: StoryInput, rng: StoryRng): Candidate | null {
  if (!cands.length) return null;
  const lastCat = inp.usage.episodes.length ? inp.usage.episodes[inp.usage.episodes.length - 1].category : null;
  const byHand = cands.filter((c) => c.forced);
  if (byHand.length) return byHand[0];
  if (inp.category) {
    const forced = cands.filter((c) => c.category === inp.category);
    if (forced.length) return rng.pick(forced);
  }
  let pool = cands.filter((c) => c.category !== lastCat);
  if (!pool.length) pool = cands;
  // long-term balance: stories about a character who had less attention lately are a little more likely
  const ex = exposureStats(inp.history);
  const w = (c: Candidate) => Math.pow(Math.max(0, inp.settings.weights[c.tier] ?? 0), 1.5) * Math.max(0, c.weight ?? 1) * exposureBoost(ex, c.focus, inp.history.length);
  // spread a tier's weight over its candidates, so many small candidates do not outvote one important one
  const perTier = new Map<Tier, number>();
  for (const c of pool) perTier.set(c.tier, (perTier.get(c.tier) ?? 0) + 1);
  const usable = pool.filter((c) => w(c) > 0);
  if (!usable.length) return rng.pick(pool);
  return rng.weighted(usable, (c) => w(c) / perTier.get(c.tier)!);
}

// ---- writing the script ---------------------------------------------------------------------------------------------

const SOUND_FOR: Partial<Record<Emotion, LineSound>> = { excited: 'cheer', surprised: 'boing', angry: 'sting' };

export function makeLine(episode: number, seq: number, speaker: CharKey, text: string, emotion: Emotion, dialogueId: string): ScriptLine {
  const { type, hold } = sceneLineSeconds(text, true);
  return {
    id: `l${episode}-${seq}-${(hashString(`${speaker}|${text}|${seq}`) % 46656).toString(36)}`,
    seq,
    speaker,
    text,
    emotion,
    expression: EMOTION_MOOD[emotion],
    action: EMOTION_ACTION[emotion],
    duration: Math.round((type + hold) * 100) / 100,
    sound: SOUND_FOR[emotion] ?? '',
    dialogueId,
  };
}

/** seconds the opening takes: lines with the scene's own timing, then the hook card */
export function scriptSeconds(lines: readonly Pick<ScriptLine, 'speaker' | 'text'>[], hook: string): number {
  const idx = (k: CharKey) => CHAR_KEYS.indexOf(k);
  const timed = timeScene(
    lines.map((l) => ({ speaker: idx(l.speaker), text: l.text })),
    SMART_OPENING,
    undefined,
    true,
  );
  return Math.round((sceneSeconds(timed, true) + (hook.trim() ? HOOK_SECONDS : 0)) * 100) / 100;
}

/** recomputes durations, order and total after an edit */
export function retime(script: EpisodeScript): EpisodeScript {
  const lines = script.lines.map((l, i) => {
    const { type, hold } = sceneLineSeconds(l.text, true);
    return { ...l, seq: i + 1, expression: EMOTION_MOOD[l.emotion] ?? l.expression, duration: Math.round((type + hold) * 100) / 100 };
  });
  return { ...script, lines, seconds: scriptSeconds(lines, script.hook) };
}

function others(focus: CharKey): CharKey[] {
  return CHAR_KEYS.filter((k) => k !== focus);
}

/** writes the episode's opening story, with the sound effects of its lines (a laughing crowd, a pet) */
export function generateStory(inp: StoryInput): EpisodeScript {
  let s = composeStory(inp);
  // the video opens and ends with the bet, so a story without one is only kept when nothing else fits (or on a birthday)
  if ((inp.betShare ?? 0) >= 1 && !inp.category && s.category !== 'birthday')
    for (let i = 1; i <= 12 && !s.thread?.id; i++) {
      const next = composeStory({ ...inp, seed: (inp.seed + Math.imul(i, 0x9e3779b1)) >>> 0 });
      if (next.thread?.id) s = next;
    }
  return { ...s, lines: addLineSounds(s.lines, inp.profiles) };
}

function composeStory(inp: StoryInput): EpisodeScript {
  const stats = computeStats(inp.history);
  const rng = new StoryRng(inp.seed ^ hashString(`story|${inp.episode}`));
  const cands = storyCandidates(inp, stats);
  // try the chosen story; if it cannot fill 3 lines in 10–15 s, try others
  for (let attempt = 0; attempt < 12; attempt++) {
    const c = chooseStory(cands, inp, rng);
    if (!c) break;
    const s = writeStory(addSupportingTheme(c, inp.memory), inp, stats, rng);
    if (s) return s;
    cands.splice(cands.indexOf(c), 1);
  }
  // last resort: a plain season-style opener (always fillable)
  const focus = rng.pick(CHAR_KEYS);
  return writeStory(
    { category: 'friendly', tier: 'comedy', focus, slot: 'open.friendly', vars: { focus: inp.profiles[focus].name }, kinds: ['joke'], facts: {} },
    inp,
    stats,
    rng,
    true,
  )!;
}

/** first lines that do not hook anyone */
export const GENERIC_OPENING = /^(welcome( to)?|let'?s race|i'?m ready|today is a new day|i think i (will|can) win|ready to race|here we go)\b/i;

/** stories the characters tell in their own voice (events, promises, birthdays and arcs keep their written openings) */
const VOICED: StoryCategory[] = [
  'season-opener',
  'previous-winner',
  'second-place',
  'third-place',
  'last-place',
  'revenge',
  'win-streak',
  'loss-streak',
  'milestone',
  'underdog',
  'rivalry',
  'friendly',
  'food',
  'family',
  'misunderstanding',
];
const CATEGORY_TOPIC: Partial<Record<StoryCategory, Topic>> = { food: 'food', family: 'family' };
/** share of voiced episodes built on a bet; the others are an argument on a topic */
const BET_SHARE = 0.35;
/** the same when the story is only told in the break room: always, as the opening and the payoff show the bet */
export const BET_SHARE_BREAK = 1;
/** …and then a bet may come back after this many episodes (there are 20 of them) */
const BET_COOLDOWN_BREAK = 12;

function isVoiced(c: Candidate, opener: CharKey): boolean {
  return VOICED.includes(c.category) && opener === c.focus && c.tier !== 'special' && !c.forced && !c.refs?.promiseId && !c.refs?.supportPromiseId;
}

function writeStory(c: Candidate, inp: StoryInput, stats: UniverseStats, rng: StoryRng, force = false): EpisodeScript | null {
  const P = inp.profiles;
  for (let tries = 0; tries < 6; tries++) {
    const ctx: PickContext = { episode: inp.episode, usage: inp.usage, settings: inp.settings, profiles: P, used: new Set(), texts: [] };
    const lines: ScriptLine[] = [];
    let stakes = c.stakes ?? '';
    let event = c.event ?? '';
    let promiseLine: { to: string; what: string } | undefined;
    let replyKind = '';
    let topic: Topic | '' = '';
    const push = (speaker: CharKey, p: Picked | null) => {
      if (!p) return false;
      if (p.entry.slot.startsWith('resp.')) replyKind = p.entry.slot.slice(5);
      ctx.used.add(p.entry.id);
      ctx.texts.push(p.text);
      lines.push(makeLine(inp.episode, lines.length + 1, speaker, p.text, p.entry.emotion, p.entry.id));
      return true;
    };
    const opener = c.opener && c.opener !== c.focus ? c.opener : c.focus;
    // the responder: the focus answers someone who opened for them; otherwise the candidate's or a weighted pick
    const responder = opener !== c.focus ? c.focus : c.responder && c.responder !== c.focus ? c.responder : pickResponder(c, P, rng, inp.memory);
    const kind = pickKind(c, responder, rng, inp.memory);
    const rvars: Vars = { ...c.vars, focus: P[c.focus].name, other: P[opener].name };
    /** the argument: a reply on the topic, the focus doubles down, then chaos (a surprise and a roast) or a roast battle */
    const writeBanter = (t: Topic): EpisodeScript | null => {
      const b = responder;
      const c3 = rng.pick(others(c.focus).filter((k) => k !== b));
      const line = (who: CharKey, slot: string) => push(who, pickLine(slot, who, { focus: P[who].name }, ctx, rng));
      if (!line(b, `v.${t}.reply`) || !line(c.focus, `v.${t}.push`)) return null;
      const battle = c.category === 'rivalry' || rng.next() < 0.3;
      if (battle) {
        if (!line(b, `v.roast.${c.focus}`) || !line(c.focus, `v.roast.${b}`)) return null;
      } else {
        if (!line(c3, 'v.surprise')) return null;
        // whoever did not speak last before the interruption answers the nonsense
        if (!line(b, `v.roast.${c3}`)) return null;
      }
      const hook = makeHook(c, '', P, rng);
      while (scriptSeconds(lines, hook) > STORY_MAX_SECONDS && lines.length > 4) lines.pop();
      const seconds = scriptSeconds(lines, hook);
      if (seconds > STORY_MAX_SECONDS) return null;
      return {
        mode: 'smart',
        category: c.category,
        focus: c.focus,
        lines,
        hook,
        cliffhangerId: c.cliff?.id ?? '',
        eventId: '',
        seconds,
        seed: inp.seed,
        stakes: '',
        responder: b,
        responseKind: battle ? 'rival' : 'tease',
        facts: { ...c.facts, topic: t, previousRank: stats.previous ? rankIn(stats.previous.outcome, c.focus) : 0 },
        memory: { ...emptyRefs(), ...(c.refs ?? {}) },
        thread: { id: '', topic: t, focus: c.focus, other: b, name: P[c.focus].name },
      };
    };
    if (c.scripted?.length) {
      // 1. ready-made lines (a running joke, a hand-made event)
      for (const l of c.scripted) {
        ctx.texts.push(l.text);
        lines.push(makeLine(inp.episode, lines.length + 1, l.speaker, l.text, l.emotion, ''));
      }
    } else if (isVoiced(c, opener)) {
      // 1. the focus opens in their own voice, on a topic the whole episode then stays with
      topic = CATEGORY_TOPIC[c.category] ?? rng.pick(TOPICS);
      let slot = `v.${topic}.say`;
      event = '';
      const mood = betMood(c.category);
      if (stats.previous && (mood === 'up' || mood === 'down') && rng.next() < 0.65) {
        const won = stats.previous.outcome.winners.includes(c.focus);
        slot = won ? 'v.open.won' : 'v.open.lost';
        topic = won ? 'fame' : 'excuses';
      }
      const open = pickLine(slot, opener, c.vars, ctx, rng, { opening: true });
      if (!open) continue;
      push(opener, open);
      if (rng.next() >= (inp.betShare ?? BET_SHARE)) {
        const s = writeBanter(topic);
        if (s) return s;
        continue;
      }
    } else {
      // 1. the opener (usually the focus character) states the story
      const open = pickLine(c.slot, opener, c.vars, ctx, rng, { opening: true });
      if (!open) return null;
      // the first line must hook the viewer, never a generic "welcome / I'm ready"
      if (GENERIC_OPENING.test(open.text) && tries < 5) continue;
      if (open.entry.event && !event) event = open.entry.event;
      if (c.event && open.entry.event && c.event !== open.entry.event && !c.event.startsWith('birthday')) continue;
      stakes = stakes || open.stakes;
      promiseLine = open.entry.promise;
      push(opener, open);
    }
    // 2a. the usual shape: the opener leads to a bet that the race and the ending pay off (one story, start to end)
    const promised = !!(c.refs?.promiseId || c.refs?.supportPromiseId || promiseLine);
    if (!c.scripted?.length && opener === c.focus && c.category !== 'birthday' && !promised) {
      const named = addressed(lines[0].text, c.focus, P);
      const from = named ? [named] : c.responder && c.responder !== c.focus ? [c.responder] : [responder];
      const cooldown = (inp.betShare ?? 0) >= 1 ? Math.min(BET_COOLDOWN_BREAK, inp.settings.dialogueCooldown) : inp.settings.dialogueCooldown;
      const bet =
        pickBet(c.focus, from, inp.episode, inp.usage, cooldown, rng) ??
        (named || c.category === 'rivalry' ? null : pickBet(c.focus, others(c.focus), inp.episode, inp.usage, cooldown, rng));
      if (bet) {
        for (const l of threadOpening(
          bet,
          c.focus,
          lines[0].dialogueId.startsWith('v.') && !lines[0].dialogueId.startsWith('v.open.') ? 'friendly' : c.category,
          P,
          rng,
          lines[0].text,
        ))
          lines.push(makeLine(inp.episode, lines.length + 1, l.speaker, l.text, l.emotion, l.id));
        // a continued cliffhanger keeps its question; otherwise the bet asks it
        const hook = c.cliff && c.cliff.text.length <= 70 ? c.cliff.text : threadHook(bet, P[c.focus].name);
        const seconds = scriptSeconds(lines, hook);
        const clash = lines.some((a, i) => lines.some((b, j) => j > i && (similarity(a.text, b.text) >= SIMILAR || sharesPhrase(a.text, b.text))));
        if (!clash && seconds <= STORY_MAX_SECONDS)
          return {
            mode: 'smart',
            category: c.category,
            focus: c.focus,
            lines,
            hook,
            cliffhangerId: c.cliff?.id ?? '',
            eventId: event,
            seconds,
            seed: inp.seed,
            stakes,
            responder: bet.other,
            responseKind: c.category === 'rivalry' ? 'rival' : 'tease',
            facts: { ...c.facts, previousRank: stats.previous ? rankIn(stats.previous.outcome, c.focus) : 0 },
            memory: { ...emptyRefs(), ...(c.refs ?? {}) },
            thread: { id: bet.id, focus: c.focus, other: bet.other, name: P[c.focus].name },
          };
        if (tries < 5) continue;
        lines.length = 1;
      }
    }
    // 2b. someone answers (conflict / thanks)
    const kinds = [kind, ...c.kinds.filter((k) => k !== kind), ...['tease', 'doubt', 'support', 'joke'].filter((k) => !c.kinds.includes(k))];
    if (lines.length < 2) {
      const who = lines[0].speaker === c.focus ? responder : c.focus;
      if (!push(who, pickAny([...(c.slot === 'open.revenge-margin' ? ['resp.revenge-margin'] : []), ...kinds.map((k) => `resp.${k}`)], who, rvars, ctx, rng))) return null;
    }
    // 3. the focus character answers back (a supporting promise, or a signature line now and then); after an
    //    encouragement the third voice chimes in instead
    const third = others(c.focus).filter((k) => k !== responder && k !== opener);
    if (lines.length < 3) {
      if (opener !== c.focus) {
        const who = third.length ? rng.pick(third) : c.focus;
        if (!push(who, pickAny(['resp.joke', 'resp.tease', 'resp.support', 'sig'], who, rvars, ctx, rng))) return null;
      } else {
        // the focus answers what was just said to them (an exchange, not separate announcements)
        const retort = replyKind && replyKind !== 'revenge-margin' ? [`retort.${replyKind}`] : ['retort.rival'];
        const closeSlots = c.refs?.supportPromiseId
          ? ['mem.promise.aside', ...retort, 'close', 'sig']
          : rng.next() < 0.2
            ? ['sig', ...retort, 'close']
            : [...retort, 'close', 'sig'];
        if (!push(c.focus, pickAny(closeSlots, c.focus, { ...c.vars, ...rvars }, ctx, rng))) return null;
      }
    }
    // 4–5. if the opening is still short, another voice chimes in, then the focus closes
    const hook = makeHook(c, stakes, P, rng);
    let secs = scriptSeconds(lines, hook);
    while (secs < STORY_MIN_SECONDS && lines.length < STORY_MAX_LINES) {
      const lastSpeaker = lines[lines.length - 1].speaker;
      const who = lastSpeaker === c.focus ? (third.length ? rng.pick(third) : responder) : c.focus;
      // a third voice comments on the exchange (a comic aside), then the focus closes
      const slots = who === c.focus ? ['close', 'sig', 'resp.joke'] : ['aside', rng.pick(['resp.joke', 'resp.support', 'sig']), 'resp.joke', 'resp.support', 'sig', 'close'];
      if (!push(who, pickAny(slots, who, who === c.focus ? c.vars : rvars, ctx, rng))) break;
      secs = scriptSeconds(lines, hook);
    }
    // too long: drop the optional lines (from the end, keeping 3), then retry with other lines
    while (secs > STORY_MAX_SECONDS && lines.length > STORY_MIN_LINES) {
      lines.pop();
      secs = scriptSeconds(lines, hook);
    }
    if (!force && (secs > STORY_MAX_SECONDS || secs < STORY_MIN_SECONDS - 1.5)) continue;
    const refs: ScriptMemoryRefs = { ...emptyRefs(), ...(c.refs ?? {}) };
    return {
      mode: 'smart',
      category: c.category,
      focus: c.focus,
      lines: lines.map((l, i) => ({ ...l, seq: i + 1 })),
      hook,
      cliffhangerId: c.cliff?.id ?? '',
      eventId: event,
      seconds: secs,
      seed: inp.seed,
      stakes,
      responder,
      responseKind: opener !== c.focus ? (c.refs?.pairKind ?? 'support') : kind,
      facts: { ...c.facts, previousRank: stats.previous ? rankIn(stats.previous.outcome, c.focus) : 0, ...(promiseLine ? { promiseMade: promiseLine.what } : {}) },
      memory: refs,
    };
  }
  return null;
}

/** who answers the focus: rivals and teasing friends more often, by relationship */
function pickResponder(c: Candidate, P: Record<CharKey, CharacterProfile>, rng: StoryRng, memory?: MemoryState): CharKey {
  const pool = others(c.focus);
  const mood = c.kinds.includes('support') && !c.kinds.includes('tease') ? 'support' : c.kinds.includes('rival') ? 'rival' : 'tease';
  return rng.weighted(pool, (k) => (P[c.focus].rivals.includes(k) || P[k].rivals.includes(c.focus) ? 2 : 1) * relationshipWeight(memory, c.focus, k, mood));
}

/** how the responder answers: friends support more, teasers tease more (without memory: uniform) */
function pickKind(c: Candidate, responder: CharKey, rng: StoryRng, memory?: MemoryState): string {
  if (!memory || c.kinds.length < 2) return rng.pick(c.kinds);
  return rng.weighted(c.kinds, (k) => relationshipWeight(memory, c.focus, responder, k === 'support' ? 'support' : k === 'rival' ? 'rival' : 'tease'));
}

function makeHook(c: Candidate, stakes: string, P: Record<CharKey, CharacterProfile>, rng: StoryRng): string {
  if (c.cliff && c.cliff.text.length <= 70) return c.cliff.text;
  const vars: Vars = { ...c.vars, stakes: stakes || null };
  if (c.hook) return resolve(c.hook, vars) ?? c.hook;
  const pool = c.hookKey ? MEMORY_HOOKS[c.hookKey] : undefined;
  const opts = (pool ?? HOOKS[c.category] ?? HOOKS.manual!).map((h) => resolve(h, vars)).filter((h): h is string => !!h && h.length <= 70);
  if (opts.length) return rng.pick(opts);
  return `Can ${P[c.focus].name} win today?`;
}

/** writes a fresh line in the same slot as line `index` (another library line; hand-written lines get a closer) */
export function regenerateLine(script: EpisodeScript, index: number, inp: StoryInput, nonce: number): EpisodeScript {
  const s = replaceLine(script, index, inp, nonce);
  // only new lines get an effect: what was chosen by hand for the others stays
  const sounds = addLineSounds(s.lines, inp.profiles);
  return { ...s, lines: s.lines.map((l, i) => (script.lines[i]?.text === l.text ? l : { ...l, sound: sounds[i].sound })) };
}

function replaceLine(script: EpisodeScript, index: number, inp: StoryInput, nonce: number): EpisodeScript {
  const line = script.lines[index];
  if (!line) return script;
  const rng = new StoryRng(inp.seed ^ hashString(`line|${index}|${nonce}|${line.id}`));
  const src = line.dialogueId ? entry(line.dialogueId) : undefined;
  const slot = src && src.speaker === line.speaker ? src.slot : 'close';
  // a line of the bet: the whole bet changes, so the offer, the forfeit and the answer still belong together
  const th = isThreadLine(line.dialogueId) ? activeThread(script) : null;
  if (th && line.dialogueId.endsWith('.ask')) {
    // the question only changes its wording
    const opts = ASKS[line.speaker].filter((t) => t !== line.text);
    const lines = script.lines.map((l, i) => (i === index ? makeLine(inp.episode, i + 1, l.speaker, rng.pick(opts), l.emotion, l.dialogueId) : l));
    return retime({ ...script, lines });
  }
  if (th) {
    // the same character keeps offering (only what they say changes); a dry pool may bring back an older bet
    const bet =
      pickBet(script.focus, [th.other], inp.episode, inp.usage, inp.settings.dialogueCooldown, rng, th.bet.id) ??
      pickBet(script.focus, [th.other], inp.episode, inp.usage, 0, rng, th.bet.id);
    if (!bet) return script;
    const beats = threadOpening(bet, script.focus, script.category, inp.profiles, rng, script.lines[0]?.text ?? '');
    const beat = (id: string) => id.split('.')[2];
    const swapped = script.lines.map((l, i) => {
      const n = isThreadLine(l.dialogueId) ? beats.find((x) => beat(x.id) === beat(l.dialogueId)) : undefined;
      return n ? makeLine(inp.episode, i + 1, n.speaker, beat(n.id) === 'ask' ? l.text : n.text, n.emotion, n.id) : l;
    });
    const own = script.hook === threadHook(th.bet, inp.profiles[script.focus].name);
    return retime({
      ...script,
      lines: swapped,
      hook: own ? threadHook(bet, inp.profiles[script.focus].name) : script.hook,
      responder: bet.other,
      thread: { id: bet.id, focus: script.focus, other: bet.other, name: inp.profiles[script.focus].name },
    });
  }
  const stats = computeStats(inp.history);
  const vars: Vars = { focus: inp.profiles[script.focus].name, episode: inp.episode, ...storyVarsFor(stats, inp.profiles, script.focus) };
  const ctx: PickContext = {
    episode: inp.episode,
    usage: inp.usage,
    settings: inp.settings,
    profiles: inp.profiles,
    used: new Set([...script.lines.map((l) => l.dialogueId).filter(Boolean)]),
    texts: script.lines.filter((_, i) => i !== index).map((l) => l.text),
  };
  const p = pickLine(slot, line.speaker, vars, ctx, rng) ?? pickLine('close', line.speaker, vars, ctx, rng) ?? pickLine('resp.joke', line.speaker, vars, ctx, rng);
  if (!p) return script;
  const lines = [...script.lines];
  lines[index] = makeLine(inp.episode, index + 1, line.speaker, p.text, p.entry.emotion, p.entry.id);
  return retime({ ...script, lines, stakes: index === 0 && p.stakes ? p.stakes : script.stakes });
}

export function storyVarsFor(stats: UniverseStats, P: Record<CharKey, CharacterProfile>, focus: CharKey): Vars {
  return storyVars(stats, P, focus);
}
