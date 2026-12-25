/**
 * The episode's ending, written from the frozen race result: the winner's victory line, an emotional reaction that
 * ties back to the opening story, a cliffhanger question built from the updated statistics (and verified against
 * them), title suggestions that do not give the winner away, a description and hashtags.
 *
 * With the character memory: a kept promise gets its own victory line, an open promise colours the loser's reaction,
 * close rivals show respect, a personal record is told to the family, and the cliffhanger may ask about a promise,
 * a story arc or a running joke. Every claim is checked against the real result; the result is never changed.
 */
import {
  CHAR_KEYS,
  type CharacterProfile,
  type CharKey,
  type DialogueUsage,
  type EpisodeEnding,
  type EpisodeRecord,
  type EpisodeScript,
  type Emotion,
  type RaceOutcome,
  type ScriptLine,
  type SmartSettings,
  type StoryCategory,
} from '../types';
import { STORY_CATEGORY_LABEL } from '../types';
import { pickAny, pickLine, type PickContext } from './dialogue';
import { computeStats, h2hText, nextMilestone, rankIn, WIN_MILESTONES, type UniverseStats } from './stats';
import { makeLine } from './story';
import { activeTopic, threadEnding } from './thread';
import { fulfilledBy, isOpen } from '../memory/promises';
import { rel } from '../memory/relationships';
import type { MemoryState } from '../memory/types';
import { hashString, StoryRng, type Vars } from './text';

export interface EndingInput {
  episode: number;
  /** history before this episode */
  history: readonly EpisodeRecord[];
  script: EpisodeScript;
  outcome: RaceOutcome;
  profiles: Record<CharKey, CharacterProfile>;
  usage: DialogueUsage;
  settings: SmartSettings;
  seed: number;
  /** the character universe (absent = race history only) */
  memory?: MemoryState;
}

/** statistics including this episode's result */
export function statsAfter(history: readonly EpisodeRecord[], episode: number, outcome: RaceOutcome): UniverseStats {
  return computeStats([...history, { number: episode, outcome } as EpisodeRecord]);
}

export function generateEnding(inp: EndingInput): EpisodeEnding {
  const rng = new StoryRng((inp.seed ^ hashString(`ending|${inp.episode}`)) >>> 0);
  const before = computeStats(inp.history);
  const after = statsAfter(inp.history, inp.episode, inp.outcome);
  const P = inp.profiles;
  const o = inp.outcome;
  const s = inp.script;
  const ctx: PickContext = {
    episode: inp.episode,
    usage: inp.usage,
    settings: inp.settings,
    profiles: P,
    used: new Set(s.lines.map((l) => l.dialogueId)),
    texts: s.lines.map((l) => l.text),
  };
  const line = (seq: number, who: CharKey, slots: string[], vars: Vars): ScriptLine | null => {
    for (const slot of slots) {
      const p = pickLine(slot, who, vars, ctx, rng);
      if (p) {
        ctx.used.add(p.entry.id);
        ctx.texts.push(p.text);
        return makeLine(inp.episode, 100 + seq, who, p.text, p.entry.emotion, p.entry.id);
      }
    }
    return null;
  };
  // ---- victory
  const w = o.winners[0];
  const wa = after.chars[w];
  const wv: Vars = { streak: wa.winStreak, wins: wa.wins };
  const vslots = victorySlots(o, before, after, P);
  const topW = o.powerRanking.find((x) => x.who === w);
  const second = o.powerRanking.find((x) => x.rank === 2 && !o.winners.includes(x.who));
  if (topW) wv.power = topW.power;
  if (second && P[w].rivals.includes(second.who)) wv.rival = P[second.who].name;
  const victory: ScriptLine[] = [];
  // a kept promise comes first ("Abuela! This trophy is finally coming home!")
  const kept = fulfilledBy(inp.memory, o, after).find((p) => p.character === w);
  // an episode that argued about a topic ends on it, in the winner's own voice
  const topic = activeTopic(s);
  /** on the topic if a line is fresh, else another fresh boast or excuse before anything repeats */
  const onTopic = (seq: number, who: CharKey, beat: 'won' | 'lost'): ScriptLine | null => {
    const p = topic
      ? pickAny(
          [...new Set([topic.topic, 'fame', 'excuses'])].map((t) => `v.${t}.${beat}`),
          who,
          {},
          ctx,
          rng,
        )
      : null;
    if (!p) return null;
    ctx.used.add(p.entry.id);
    ctx.texts.push(p.text);
    return makeLine(inp.episode, 100 + seq, who, p.text, p.entry.emotion, p.entry.id);
  };
  const v1 =
    !kept && topic && o.winners.length === 1
      ? (onTopic(1, w, 'won') ?? line(1, w, vslots, wv))
      : kept
        ? (line(1, w, ['mem.win.promise'], { ...wv, recipient: kept.recipient, promise: kept.what }) ?? line(1, w, vslots, wv))
        : line(1, w, vslots, wv);
  if (v1) victory.push(v1);
  if (o.winners.length > 1) {
    const v2 = line(2, o.winners[1], ['win.tie', 'win.default'], wv);
    if (v2) victory.push(v2);
  }
  // ---- reaction: ties back to the opening story
  const focusWon = o.winners.includes(s.focus);
  // the episode's bet is paid: it closes the story the opening started
  const reaction: ScriptLine[] = threadEnding(s, focusWon, P, !!o.twins?.includes(s.focus)).map((l, i) => makeLine(inp.episode, 110 + i, l.speaker, l.text, l.emotion, l.id));
  const fvars: Vars = { focus: P[s.focus].name, stakes: s.stakes || null };
  const speaking = new Set<CharKey>(victory.map((l) => l.speaker));
  const add = (who: CharKey, slots: string[], vars: Vars) => {
    if (reaction.length >= 2 || reaction.some((l) => l.speaker === who)) return;
    const l = line(10 + reaction.length, who, slots, vars);
    if (l) reaction.push(l);
  };
  if (topic) {
    // the loser of the argument whines about it, the other one has the last word
    const loser = focusWon ? topic.other : topic.focus;
    const last = focusWon ? topic.focus : topic.other;
    const l = o.winners.includes(loser) ? null : onTopic(10, loser, 'lost');
    if (l) reaction.push(l);
    if (reaction.length) add(last, [`v.roast.${loser}`], {});
  }
  const mem = inp.memory;
  const pid = s.memory?.promiseId || s.memory?.supportPromiseId || '';
  const promise = mem && pid ? mem.promises.find((p) => p.id === pid && isOpen(p)) : undefined;
  const nm = (k: CharKey) => P[k].name;
  if (focusWon) {
    if (s.stakes && !(kept && kept.character === s.focus)) add(s.focus, ['react.won-story'], fvars);
    if (s.responder && !o.winners.includes(s.responder) && ['doubt', 'tease', 'rival'].includes(s.responseKind)) add(s.responder, ['react.doubter-wrong', 'react.loser'], fvars);
  } else {
    const r = rankIn(o, s.focus);
    const top = o.powerRanking.find((x) => x.who === w)!;
    const mine = o.powerRanking.find((x) => x.who === s.focus);
    const close = !!mine && top.power > 0 && (top.power - mine.power) / top.power <= 0.1;
    if (promise && promise.character === s.focus)
      add(s.focus, r === 2 ? ['mem.react.promise-close', 'mem.react.promise-lost'] : ['mem.react.promise-lost'], { ...fvars, recipient: promise.recipient, promise: promise.what });
    else if (mem && r === 2 && close && o.winners.length === 1 && rel(mem, w, s.focus).scores.respect >= 45 && rng.next() < 0.6) {
      // the winner respects a close runner-up; the runner-up answers
      add(w, ['mem.react.respect'], { focus: nm(s.focus) });
      add(s.focus, ['mem.react.next-time', 'react.runner-up'], { winner: nm(w) });
    } else add(s.focus, s.stakes ? ['react.lost-story', 'react.loser'] : r === 2 ? [...runnerUp(before, s.focus), 'react.loser'] : ['react.loser'], fvars);
  }
  // a rival admits the winner was better (not every time: no permanent hostility, no constant arguments)
  if (mem && reaction.length < 2 && o.winners.length === 1) {
    const second = o.powerRanking.find((x) => x.rank === 2 && x.who !== w);
    if (second) {
      const rr = rel(mem, w, second.who).scores;
      if (rr.rivalry >= 55 && rr.respect >= 45 && rng.next() < 0.5) add(second.who, ['mem.react.concede'], { winner: nm(w) });
    }
  }
  // a new personal power record, told to the family
  if (mem && reaction.length < 2)
    for (const x of o.powerRanking) {
      const b = before.chars[x.who];
      // a winner already had the victory line: the reaction belongs to someone else
      if (b.races >= 3 && x.power > b.highestPower && reaction.length < 2 && !speaking.has(x.who)) add(x.who, ['mem.react.record'], {});
    }
  if (o.firstFinisher && !o.winners.includes(o.firstFinisher)) add(o.firstFinisher, ['react.first-lost'], {});
  if (!reaction.length || (reaction.length < 2 && !speaking.size)) {
    const second = o.powerRanking.find((r) => r.rank === 2 && !o.winners.includes(r.who));
    if (second) add(second.who, [...runnerUp(before, second.who), 'react.loser'], {});
  }
  if (!reaction.length) {
    const loser = [...o.powerRanking].reverse().find((r) => !o.winners.includes(r.who));
    if (loser) add(loser.who, ['react.loser'], {});
  }
  // never one character alone: somebody answers (the best placed one who has not spoken in this scene)
  if (reaction.length === 1)
    for (const x of o.powerRanking) {
      if (reaction.length >= 2 || o.winners.includes(x.who)) continue;
      add(x.who, x.rank === 2 ? [...runnerUp(before, x.who), 'react.loser'] : ['react.loser'], {});
    }
  // ---- cliffhanger, titles, description
  const cliff = makeCliffhanger(inp, after, rng);
  const titles = makeTitles(inp, rng);
  return {
    victory,
    reaction,
    cliffhanger: cliff,
    titles,
    title: titles[0],
    description: makeDescription(inp, cliff.text),
    hashtags: makeHashtags(inp),
  };
}

// ---- cliffhangers -------------------------------------------------------------------------------------------------

export interface CliffOption {
  key: string;
  text: string;
  speaker: CharKey;
  emotion: Emotion;
  category: StoryCategory;
  chars: CharKey[];
  stats: Record<string, number>;
  score: number;
}

/** every cliffhanger the updated statistics support */
export function cliffOptions(inp: EndingInput, after: UniverseStats): CliffOption[] {
  const P = inp.profiles;
  const o = inp.outcome;
  const nm = (k: CharKey) => P[k].name;
  const out: CliffOption[] = [];
  if (o.winners.length === 1) {
    const w = o.winners[0];
    const st = after.chars[w].winStreak;
    if (st >= 2)
      out.push({
        key: `streak:${w}`,
        text: `${st} in a row. Can ${nm(w)} make it ${st + 1}?`,
        speaker: w,
        emotion: 'smug',
        category: 'win-streak',
        chars: [w],
        stats: { winStreak: st },
        score: 9,
      });
    else
      out.push({
        key: `defend:${w}`,
        text: `Can ${nm(w)} make it two in a row?`,
        speaker: w,
        emotion: 'confident',
        category: 'previous-winner',
        chars: [w],
        stats: { winStreak: st },
        score: 3,
      });
    const second = o.powerRanking.find((r) => r.rank === 2);
    const top = o.powerRanking.find((r) => r.who === w)!;
    if (second && top.power > 0) {
      const gap = top.power - second.power;
      if (gap / top.power <= 0.15)
        out.push({
          key: `revenge:${second.who}:${w}`,
          text: gap === 0 ? `A tie on power. Who breaks it next?` : `Just ${gap.toLocaleString('en-US')} power short. Can ${nm(second.who)} get revenge?`,
          speaker: second.who,
          emotion: 'determined',
          category: 'revenge',
          chars: [second.who, w],
          stats: { gap, rank: 2 },
          score: 7,
        });
    }
  }
  if (o.firstFinisher && !o.winners.includes(o.firstFinisher)) {
    const f = o.firstFinisher;
    const r = rankIn(o, f);
    out.push({
      key: `first:${f}`,
      text: `First across the line. No trophy. Can ${nm(f)} fix it?`,
      speaker: f,
      emotion: 'frustrated',
      category: r === 2 ? 'second-place' : r === 3 ? 'third-place' : 'last-place',
      chars: [f],
      stats: { firstFinish: 1, rank: r },
      score: 6,
    });
  }
  for (const k of CHAR_KEYS) {
    const s = after.chars[k];
    if (!o.participants.includes(k)) continue;
    if (s.lastStreak >= 2)
      out.push({
        key: `last:${k}`,
        text: `Last place ${s.lastStreak} times running. Can ${nm(k)} bounce back?`,
        speaker: k,
        emotion: 'sad',
        category: 'last-place',
        chars: [k],
        stats: { lastStreak: s.lastStreak },
        score: 5,
      });
    if (s.lossStreak >= 3)
      out.push({
        key: `drought:${k}`,
        text: `${s.lossStreak} races without a win. Can ${nm(k)} end it?`,
        speaker: k,
        emotion: 'frustrated',
        category: 'loss-streak',
        chars: [k],
        stats: { lossStreak: s.lossStreak },
        score: 5,
      });
    const m = nextMilestone(s);
    if (m)
      out.push({
        key: `milestone:${k}:${m}`,
        text: `One win from ${m} titles. Can ${nm(k)} do it?`,
        speaker: k,
        emotion: 'determined',
        category: 'milestone',
        chars: [k],
        stats: { wins: s.wins, milestone: m },
        score: 8,
      });
    for (const r of P[k].rivals) {
      if (r === k || !o.participants.includes(r) || k > r) continue;
      const a = after.h2h[`${k}>${r}`] ?? 0;
      const b = after.h2h[`${r}>${k}`] ?? 0;
      if (a + b >= 2 && Math.abs(a - b) <= 1)
        out.push({
          key: `rivalry:${k}:${r}`,
          text: `${nm(k)} vs ${nm(r)}: ${h2hText(after, k, r)}. Who leads next?`,
          speaker: k,
          emotion: 'determined',
          category: 'rivalry',
          chars: [k, r],
          stats: { [`${k}>${r}`]: a, [`${r}>${k}`]: b },
          score: 4,
        });
    }
  }
  // ---- the character memory: open promises, story arcs, a running joke the owner just lost with
  const mem = inp.memory;
  if (mem) {
    const keptNow = new Set(fulfilledBy(mem, o, after).map((p) => p.id));
    for (const p of mem.promises) {
      if (!isOpen(p) || keptNow.has(p.id) || !o.participants.includes(p.character)) continue;
      const featured = inp.script.memory?.promiseId === p.id || inp.script.memory?.supportPromiseId === p.id;
      const text = `${nm(p.character)} still owes ${p.recipient} ${p.what}.`;
      if (text.length <= 80)
        out.push({ key: `promise:${p.id}`, text, speaker: p.character, emotion: 'determined', category: 'promise', chars: [p.character], stats: {}, score: featured ? 8 : 6 });
    }
    for (const a of mem.arcs) {
      if (a.status !== 'active') continue;
      const k = a.character;
      const b = a.supporting[0];
      let text = '';
      if (a.type === 'race-to' && b && a.stats.target && after.chars[k].wins < a.stats.target && after.chars[b].wins < a.stats.target)
        text = `Can ${nm(k)} reach ${a.stats.target} wins before ${nm(b)}?`;
      else if (a.type === 'perfect-strategy' && !o.winners.includes(k)) text = `Will ${nm(k)}'s new strategy finally work?`;
      else if (a.type === 'defend-title' && CHAR_KEYS.every((x) => x === k || after.chars[x].wins < after.chars[k].wins)) text = `Can anyone catch ${nm(k)}?`;
      else if (a.type === 'friendship' && b) text = `Will ${nm(b)} return the favour to ${nm(k)}?`;
      if (text) out.push({ key: `arc:${a.id}`, text, speaker: k, emotion: 'determined', category: 'story-arc', chars: b ? [k, b] : [k], stats: { ...a.stats }, score: 7 });
    }
    const jid = inp.script.memory?.jokeId;
    const j = jid ? mem.jokes.find((x) => x.id === jid) : undefined;
    if (j && j.cliff && !o.winners.includes(j.owner)) {
      const pet = P[j.owner].pets.find((x) => x.enabled && x.name.trim())?.name ?? '';
      const text = j.cliff.replace('{pet}', pet).replace('{focus}', nm(j.owner));
      if (!text.includes('{') && (pet || !j.cliff.includes('{pet}')))
        out.push({ key: `joke:${j.id}`, text, speaker: j.owner, emotion: 'determined', category: 'running-joke', chars: [j.owner], stats: {}, score: 4 });
    }
  }
  return out;
}

/** true when the statistics (and the character memory, for promises / arcs / jokes) still support the claim */
export function verifyCliffhanger(c: { key: string; chars: CharKey[]; stats: Record<string, number> }, after: UniverseStats, outcome?: RaceOutcome, memory?: MemoryState): boolean {
  const [kind] = c.key.split(':');
  const k = c.chars[0];
  const s = after.chars[k];
  if (!s) return false;
  switch (kind) {
    case 'streak':
      return s.winStreak === c.stats.winStreak && s.winStreak >= 2;
    case 'defend':
      return s.winStreak === c.stats.winStreak && s.winStreak >= 1;
    case 'revenge':
      return !!outcome && rankIn(outcome, k) === 2 && outcome.winners.includes(c.chars[1]);
    case 'first':
      return !!outcome && outcome.firstFinisher === k && !outcome.winners.includes(k);
    case 'last':
      return s.lastStreak === c.stats.lastStreak && s.lastStreak >= 2;
    case 'drought':
      return s.lossStreak === c.stats.lossStreak && s.lossStreak >= 3;
    case 'milestone':
      return s.wins === c.stats.wins && s.wins + 1 === c.stats.milestone;
    case 'rivalry': {
      const r = c.chars[1];
      return (after.h2h[`${k}>${r}`] ?? 0) === c.stats[`${k}>${r}`] && (after.h2h[`${r}>${k}`] ?? 0) === c.stats[`${r}>${k}`];
    }
    case 'promise': {
      const id = c.key.slice('promise:'.length);
      const p = memory?.promises.find((x) => x.id === id);
      return !!p && isOpen(p) && p.character === k && !(outcome && fulfilledBy(memory, outcome, after).some((x) => x.id === id));
    }
    case 'arc': {
      const a = memory?.arcs.find((x) => x.id === c.key.slice('arc:'.length));
      if (!a || a.status !== 'active') return false;
      if (a.type === 'race-to') return !!a.stats.target && c.chars.every((x) => after.chars[x].wins < a.stats.target!);
      return true;
    }
    case 'joke':
      return !!memory?.jokes.some((x) => x.id === c.key.slice('joke:'.length) && x.active);
    default:
      return false;
  }
}

function makeCliffhanger(inp: EndingInput, after: UniverseStats, rng: StoryRng): EpisodeEnding['cliffhanger'] {
  const recentKeys = new Set(inp.usage.episodes.filter((u) => inp.episode - u.episode <= inp.settings.cliffCooldown).map((u) => u.cliff));
  let opts = cliffOptions(inp, after).filter((c) => verifyCliffhanger(c, after, inp.outcome, inp.memory));
  const fresh = opts.filter((c) => !recentKeys.has(c.key));
  if (fresh.length) opts = fresh;
  // prefer a different story category than this episode's, so the next opening changes
  const other = opts.filter((c) => c.category !== inp.script.category);
  if (other.length) opts = other;
  opts.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const best = opts.filter((c) => c.score === opts[0]?.score);
  const c = best.length ? rng.pick(best) : null;
  if (!c) {
    const w = inp.outcome.winners[0];
    return { text: 'Who takes the next Power Grid?', speaker: w, emotion: 'confident', key: 'open', category: 'previous-winner', chars: [w], stats: {} };
  }
  return { text: c.text, speaker: c.speaker, emotion: c.emotion, key: c.key, category: c.category, chars: c.chars, stats: c.stats };
}

// ---- titles -------------------------------------------------------------------------------------------------------

function makeTitles(inp: EndingInput, rng: StoryRng): string[] {
  const P = inp.profiles;
  const s = inp.script;
  const f = P[s.focus].name;
  const r = s.responder ? P[s.responder].name : '';
  const n = inp.episode;
  const pool = [
    s.hook ? `${s.hook.replace(/[.!]+$/, '')} | Power Quest #${n}` : '',
    r ? `${f} vs ${r}: Who Wins the Power Grid? (Episode ${n})` : '',
    `${STORY_CATEGORY_LABEL[s.category]}: Power Quest Episode ${n}`,
    `Nobody Saw This Final Calculation Coming | Episode ${n}`,
    `${f} Has Something to Prove | Power Quest #${n}`,
    `The Power Grid Decides Everything | Episode ${n}`,
  ].filter(Boolean);
  const out = pool.slice(0, 2);
  const rest = pool.slice(2);
  while (out.length < 3 && rest.length) out.push(rest.splice(rng.int(0, rest.length), 1)[0]);
  return out.map((t) => t.slice(0, 100));
}

function makeDescription(inp: EndingInput, cliff: string): string {
  const P = inp.profiles;
  const s = inp.script;
  const cast = inp.outcome.participants.map((k) => P[k].name).join(', ');
  return [
    `Power Quest: Smart Power Grid, episode ${inp.episode}. ${s.hook}`,
    `${cast} race through the power grid. Every skill orb changes their power, and only the final calculation decides the champion: finishing first is not enough.`,
    `Next episode: ${cliff}`,
  ].join('\n\n');
}

function makeHashtags(inp: EndingInput): string[] {
  const P = inp.profiles;
  const tags = ['#PowerQuest', '#MarbleRace', '#PhysicsSimulation', '#Satisfying', `#${P[inp.script.focus].name.replace(/[^A-Za-z0-9]/g, '')}`];
  if (inp.settings.aspect === '9:16') tags.push('#Shorts');
  return tags;
}

/**
 * The victory slots for what this win really is, checked against the history (before = without this race,
 * after = with it): a first win never gets "another one for the shelf", "three in a row" only after three, etc.
 */
export function victorySlots(o: RaceOutcome, before: UniverseStats, after: UniverseStats, P: Record<CharKey, CharacterProfile>): string[] {
  if (o.winners.length > 1) return ['win.tie', 'win.default'];
  const w = o.winners[0];
  const wa = after.chars[w];
  const wb = before.chars[w];
  const top = o.powerRanking.find((x) => x.who === w)!;
  const second = o.powerRanking.find((x) => x.rank === 2 && !o.winners.includes(x.who));
  const gap = second ? top.power - second.power : Infinity;
  const close = gap <= Math.max(15, Math.abs(top.power) * 0.05);
  const out: string[] = [];
  if (wa.wins === 1) out.push('win.first');
  else if (WIN_MILESTONES.includes(wa.wins)) out.push('win.milestone');
  if (wa.winStreak >= 3 && wa.winStreak > wb.bestWinStreak && wb.bestWinStreak >= 2) out.push('win.best-streak');
  if (wa.winStreak >= 3) out.push('win.three');
  else if (wa.winStreak === 2) out.push('win.streak');
  if (wb.lossStreak >= 3 && wa.wins > 1) out.push('win.drought');
  if (close && second) out.push('win.close');
  if (second && P[w].rivals.includes(second.who)) out.push('win.rival');
  if (wb.races >= 3 && top.power > wb.highestPower) out.push('win.record');
  if (wb.lastStreak >= 1 && wa.wins > 1) out.push('win.comeback');
  if (wa.wins === 2 && wa.winStreak < 2) out.push('win.second');
  if (wa.wins >= 2) out.push('win.repeat');
  out.push('win.default');
  return out;
}

/** a runner-up who was also second last time gets an "again" line */
export function runnerUp(before: UniverseStats, who: CharKey): string[] {
  return before.chars[who].lastRank === 2 ? ['react.runner-up-again', 'react.runner-up'] : ['react.runner-up'];
}
