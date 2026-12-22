/**
 * After the race: what the episode suggests adding to the character universe (new memories, promises made, kept or
 * broken, arc progress, relationship changes, new running jokes). Proposals are reviewed with the ending and applied
 * only when the rendered video has been validated and the episode is committed; ids are derived from the draft, so a
 * retried render or a second commit never duplicates anything. Ordinary moments do not become memories: only firsts,
 * milestones, streaks, records, close races, promises, personal events and relationship moments with story value.
 */
import { entry } from '../library';
import { computeStats, WIN_MILESTONES, type UniverseStats } from '../engine/stats';
import { CHAR_KEYS, type CharacterProfile, type CharKey, type Emotion, type EpisodeEnding, type EpisodeRecord, type EpisodeScript, type RaceOutcome } from '../types';
import { arcProposals, promotePlanned } from './arcs';
import { pairKey } from './defaults';
import { conditionFor, conditionMet, fulfilledBy, isOpen, resolveRecipient } from './promises';
import { applyRelationshipChange, relationshipChanges } from './relationships';
import type { CharacterMemory, CharacterPromise, MemoryCategory, MemoryProposals, MemoryState, RunningJoke, StoryArc } from './types';

export interface ProposeInput {
  episode: number;
  draftId: string;
  date: string;
  history: readonly EpisodeRecord[];
  script: EpisodeScript;
  outcome: RaceOutcome;
  ending: EpisodeEnding;
  profiles: Record<CharKey, CharacterProfile>;
  memory: MemoryState;
  now?: number;
}

export function emptyProposals(): MemoryProposals {
  return { memories: [], memoryUpdates: [], newPromises: [], promiseUpdates: [], newArcs: [], arcUpdates: [], relationships: [], newJokes: [] };
}

/** the opener's event category → the memory category it becomes */
const EVENT_MEMORY: Partial<Record<EpisodeScript['category'], MemoryCategory>> = {
  birthday: 'birthday',
  family: 'family-celebration',
  pet: 'pet-incident',
  commitment: 'personal-appointment',
  misunderstanding: 'funny-misunderstanding',
  food: 'funny-misunderstanding',
  'lucky-charm': 'favourite-activity',
  accessory: 'new-habit',
  mystery: 'unresolved-challenge',
  'power-discovery': 'personal-challenge',
};

export function proposeMemories(inp: ProposeInput): MemoryProposals {
  const out = emptyProposals();
  const m = inp.memory;
  const P = inp.profiles;
  const o = inp.outcome;
  const s = inp.script;
  const nm = (k: CharKey) => P[k].name;
  const now = inp.now ?? Date.now();
  const before = computeStats(inp.history);
  const after: UniverseStats = computeStats([...inp.history, { number: inp.episode, outcome: o } as EpisodeRecord]);
  const tag = `${String(inp.episode).padStart(6, '0')}-${inp.draftId.slice(0, 6)}`;
  let seq = 0;
  const said = (k: CharKey) => [...inp.ending.victory, ...inp.ending.reaction].find((l) => l.speaker === k)?.text ?? '';
  const mem = (
    k: CharKey,
    category: MemoryCategory,
    title: string,
    phrase: string,
    description: string,
    importance: number,
    extra: Partial<CharacterMemory> = {},
  ): CharacterMemory => ({
    id: `mem-${tag}-${seq++}`,
    sourceEpisodeId: '',
    sourceEpisode: inp.episode,
    character: k,
    related: [],
    people: [],
    category,
    title,
    phrase,
    description,
    dialogue: '',
    emotion: 'neutral' as Emotion,
    importance,
    createdAt: now,
    storyDate: inp.date,
    lastReferenced: 0,
    references: 0,
    cooldown: 0,
    status: 'active',
    arcId: '',
    promiseId: '',
    autoReference: true,
    permanent: false,
    needsResolution: false,
    origin: 'auto',
    ...extra,
  });
  const add = (reason: string, x: CharacterMemory, accept = true) => out.memories.push({ accept, reason, memory: x });
  const ranking = [...o.powerRanking].sort((a, b) => a.rank - b.rank);
  const runnerUp = ranking.find((r) => r.rank > 1)?.who;

  // ---- competition memories
  for (const w of o.winners) {
    const b = before.chars[w];
    const a = after.chars[w];
    if (b.wins === 0)
      add(
        'First official win',
        mem(w, 'first-victory', `${nm(w)}'s first victory`, 'my first victory', `Episode ${inp.episode}: ${nm(w)} won for the first time with ${o.finalPower[w] ?? 0} power.`, 85, {
          permanent: true,
          emotion: 'proud',
          dialogue: said(w),
          related: runnerUp ? [runnerUp] : [],
        }),
      );
    else if (WIN_MILESTONES.includes(a.wins))
      add(
        `Win number ${a.wins}`,
        mem(w, 'championship-milestone', `${nm(w)} reaches ${a.wins} wins`, `win number ${a.wins}`, `Episode ${inp.episode}: ${nm(w)}'s ${a.wins}th official win.`, 75, {
          permanent: true,
          emotion: 'proud',
          dialogue: said(w),
        }),
      );
    if (a.winStreak >= 3 && a.winStreak > b.bestWinStreak)
      add(
        `${a.winStreak} wins in a row`,
        mem(
          w,
          'long-win-streak',
          `${nm(w)}'s ${a.winStreak}-race winning streak`,
          `my ${a.winStreak}-race winning streak`,
          `${nm(w)} won ${a.winStreak} races in a row (episodes ${inp.episode - a.winStreak + 1}–${inp.episode}).`,
          60,
          {
            emotion: 'smug',
          },
        ),
      );
    if (b.lossStreak >= 4 && b.wins > 0)
      add(
        `Won after ${b.lossStreak} races without a win`,
        mem(
          w,
          'unexpected-comeback',
          `${nm(w)} ends a ${b.lossStreak}-race drought`,
          'my big comeback',
          `Episode ${inp.episode}: ${nm(w)} won after ${b.lossStreak} races without a win.`,
          65,
          {
            emotion: 'excited',
            dialogue: said(w),
          },
        ),
      );
    // an open "drought" memory is resolved by the win
    for (const x of m.memories)
      if (x.character === w && x.category === 'long-losing-streak' && x.status === 'unresolved')
        out.memoryUpdates.push({ accept: true, id: x.id, status: 'resolved', note: `Ended by the win in episode ${inp.episode}.` });
  }
  for (const k of CHAR_KEYS) {
    if (after.chars[k].lossStreak === 6)
      add(
        'Six races without a win',
        mem(k, 'long-losing-streak', `${nm(k)}: six races without a win`, 'my long losing streak', `After episode ${inp.episode}, ${nm(k)} had gone six races without a win.`, 45, {
          status: 'unresolved',
          needsResolution: true,
          emotion: 'frustrated',
        }),
      );
  }
  const top = ranking[0];
  if (top && before.highest && before.episodes >= 3 && top.power > before.highest.power)
    add(
      'New all-time power record',
      mem(
        top.who,
        'power-record',
        `${nm(top.who)} sets the power record (${top.power.toLocaleString('en-US')})`,
        'my power record',
        `Episode ${inp.episode}: ${top.power.toLocaleString('en-US')} power, the highest ever.`,
        55,
        {
          emotion: 'proud',
        },
      ),
    );
  const second = ranking[1];
  if (top && second && o.winners.length === 1 && top.power > 0 && (top.power - second.power) / top.power <= 0.02) {
    const h = (after.h2h[`${top.who}>${second.who}`] ?? 0) + (after.h2h[`${second.who}>${top.who}`] ?? 0);
    const historic = h >= 8 && (P[top.who].rivals.includes(second.who) || P[second.who].rivals.includes(top.who));
    add(
      'A photo finish on power',
      mem(
        top.who,
        historic ? 'historic-rivalry' : 'memorable-race',
        `${nm(top.who)} edges ${nm(second.who)} by ${(top.power - second.power).toLocaleString('en-US')} power`,
        `the day I beat ${nm(second.who)} by ${(top.power - second.power).toLocaleString('en-US')}`,
        `Episode ${inp.episode}: one of the closest results so far.`,
        historic ? 55 : 40,
        { related: [second.who] },
      ),
    );
  }
  const prevWinner = before.previous?.outcome.winners[0];
  const last = ranking[ranking.length - 1];
  if (prevWinner && last && last.who === prevWinner && before.previous!.outcome.winners.length === 1)
    add(
      'From first to last',
      mem(
        prevWinner,
        'significant-defeat',
        `${nm(prevWinner)} goes from first to last`,
        'the day I went from first to last',
        `Episode ${inp.episode}: the previous winner finished last.`,
        35,
        {
          emotion: 'frustrated',
        },
      ),
      false,
    );

  // ---- the opening's personal story
  const opener = s.lines[0];
  const src = opener?.dialogueId ? entry(opener.dialogueId) : undefined;
  const focusWon = o.winners.includes(s.focus);
  const evCat = s.memory?.eventId ? undefined : EVENT_MEMORY[s.category];
  if (s.eventId && evCat && !src?.promise && s.stakes) {
    const cat: MemoryCategory = s.category === 'experiment' ? (focusWon ? 'personal-achievement' : 'embarrassing-incident') : evCat;
    add(
      'Personal story of this episode',
      mem(
        s.focus,
        cat,
        `${nm(s.focus)}: ${s.stakes.charAt(0).toUpperCase()}${s.stakes.slice(1)}`,
        s.stakes,
        `${opener.text} (${focusWon ? 'and won' : `finished ${ordinal(rankOf(o, s.focus))}`})`,
        focusWon ? 55 : 40,
        {
          emotion: opener.emotion,
          dialogue: opener.text,
          related: s.responder ? [s.responder] : [],
          status: cat === 'unresolved-challenge' ? 'unresolved' : 'active',
          needsResolution: cat === 'unresolved-challenge',
        },
      ),
    );
  }
  if (s.category === 'experiment' && s.eventId && !evCat)
    add(
      'Experiment result',
      mem(
        s.focus,
        focusWon ? 'personal-achievement' : 'embarrassing-incident',
        `${nm(s.focus)}: ${s.stakes || 'an experiment'}`,
        s.stakes || 'my experiment',
        `${opener?.text ?? ''} (${focusWon ? 'it worked' : 'it did not work'})`,
        focusWon ? 50 : 38,
        {
          emotion: opener?.emotion ?? 'neutral',
          dialogue: opener?.text ?? '',
        },
      ),
    );

  // ---- promises: made, kept, progress, broken
  const kept = fulfilledBy(m, o, after);
  const newPromises: CharacterPromise[] = [];
  const makePromise = (k: CharKey, recipient: string, what: string, cond: CharacterPromise['condition'], line: string, importance: number) => {
    const p: CharacterPromise = {
      id: `prm-${tag}-${newPromises.length}`,
      character: k,
      recipient,
      what,
      description: line,
      sourceEpisode: inp.episode,
      sourceEpisodeId: '',
      condition: cond,
      status: 'pending',
      lastReferenced: inp.episode,
      fulfilledEpisode: 0,
      memoryIds: [],
      importance,
      expiresEpisode: 0,
      createdAt: now,
      progress: [],
    };
    const keptNow = conditionMet(p, o, after);
    const made = mem(k, 'promise-made', `${nm(k)} promises ${recipient} ${what}`, `my promise to ${recipient}`, line, importance, {
      emotion: 'determined',
      dialogue: line,
      people: [recipient],
      promiseId: p.id,
      status: keptNow ? 'resolved' : 'unresolved',
      needsResolution: !keptNow,
      permanent: true,
    });
    p.memoryIds.push(made.id);
    add('A promise was made', made);
    if (keptNow) {
      p.status = 'fulfilled';
      p.fulfilledEpisode = inp.episode;
      const f = mem(
        k,
        'promise-fulfilled',
        `${nm(k)} keeps the promise to ${recipient}`,
        `the day I kept my promise to ${recipient}`,
        `Promised and delivered in the same episode (${inp.episode}).`,
        90,
        {
          permanent: true,
          emotion: 'proud',
          dialogue: said(k),
          people: [recipient],
          promiseId: p.id,
          status: 'resolved',
        },
      );
      p.memoryIds.push(f.id);
      add('Promise kept right away', f);
    }
    newPromises.push(p);
    out.newPromises.push({ accept: true, reason: keptNow ? 'Made and kept in this episode' : 'Made in the opening', promise: p });
  };
  if (src?.promise && opener) {
    const to = resolveRecipient(src.promise.to, P[s.focus]);
    if (to && !m.promises.some((p) => p.character === s.focus && isOpen(p) && p.recipient === to))
      makePromise(s.focus, to, src.promise.what, conditionFor(src.promise.what), opener.text, /trophy|win/i.test(src.promise.what) ? 75 : 55);
  }
  const ev = s.memory?.eventId ? m.events.find((e) => e.id === s.memory!.eventId) : undefined;
  if (ev?.promise && ev.kinds.includes('promise'))
    makePromise(ev.character, ev.promise.recipient, ev.promise.what, ev.promise.condition, ev.line.replace(/^\[[a-z]+\]\s*/, ''), 75);
  for (const p of kept) {
    out.promiseUpdates.push({ accept: true, id: p.id, status: 'fulfilled', note: `Kept in episode ${inp.episode}.` });
    add(
      'A promise was kept',
      mem(
        p.character,
        'promise-fulfilled',
        `${nm(p.character)} keeps the promise to ${p.recipient}`,
        `the day I kept my promise to ${p.recipient}`,
        `Promised in episode ${p.sourceEpisode}, kept in episode ${inp.episode}.`,
        90,
        {
          permanent: true,
          emotion: 'proud',
          dialogue: said(p.character),
          people: [p.recipient],
          promiseId: p.id,
          status: 'resolved',
        },
      ),
    );
    for (const id of p.memoryIds) out.memoryUpdates.push({ accept: true, id, status: 'resolved', note: 'Promise kept.' });
  }
  const featuredPromise = s.memory?.promiseId || s.memory?.supportPromiseId;
  for (const p of m.promises) {
    if (!isOpen(p) || kept.some((x) => x.id === p.id)) continue;
    const r = rankOf(o, p.character);
    if (p.expiresEpisode && inp.episode >= p.expiresEpisode) {
      out.promiseUpdates.push({ accept: true, id: p.id, status: 'broken', note: `Not kept by episode ${p.expiresEpisode}.` });
      add(
        'A promise ran out',
        mem(
          p.character,
          'promise-broken',
          `${nm(p.character)} could not keep the promise to ${p.recipient}`,
          `the promise I couldn't keep to ${p.recipient}`,
          `Promised in episode ${p.sourceEpisode}.`,
          50,
          {
            emotion: 'sad',
            people: [p.recipient],
            promiseId: p.id,
          },
        ),
      );
    } else if (p.id === featuredPromise || r === 2)
      out.promiseUpdates.push({
        accept: true,
        id: p.id,
        status: 'in-progress',
        note: r === 2 ? `Episode ${inp.episode}: second. Almost.` : `Episode ${inp.episode}: tried again (${ordinal(r)}).`,
      });
  }

  // ---- relationship moments worth remembering
  const refs = s.memory;
  const helped: Array<[CharKey, CharKey]> = [];
  if (refs?.pairFrom && (refs.pairKind === 'encourage' || refs.pairKind === 'help')) {
    const from = refs.pairFrom as CharKey;
    const to = s.focus;
    helped.push([from, to]);
    add(
      refs.pairKind === 'help' ? `${nm(from)} helped ${nm(to)}` : `${nm(from)} encouraged ${nm(to)}`,
      mem(
        to,
        refs.pairKind === 'help' ? 'helping' : 'encouragement',
        `${nm(from)} ${refs.pairKind === 'help' ? 'helps' : 'encourages'} ${nm(to)}`,
        `the day you ${refs.pairKind === 'help' ? 'helped' : 'cheered'} me ${refs.pairKind === 'help' ? '' : 'up'}`.trim(),
        `${s.lines[0]?.text ?? ''} ${focusWon ? `${nm(to)} won.` : ''}`.trim(),
        focusWon ? 60 : 45,
        {
          related: [from],
          emotion: 'caring',
          dialogue: s.lines[0]?.text ?? '',
        },
      ),
    );
  }
  if (s.responder && s.responseKind === 'support') helped.push([s.responder, s.focus]);
  for (const l of inp.ending.reaction) {
    if (l.dialogueId.startsWith('react.doubter-wrong') && s.responder && l.speaker === s.responder)
      add(
        `${nm(l.speaker)} admitted ${nm(s.focus)} was right`,
        mem(s.focus, 'mutual-respect', `${nm(l.speaker)} admits ${nm(s.focus)} was right`, 'the day you admitted I was right', l.text, 40, {
          related: [l.speaker],
          emotion: 'proud',
          dialogue: l.text,
        }),
        // ordinary unless it ended a bad run
        before.chars[s.focus].lossStreak >= 3,
      );
    if (l.dialogueId.startsWith('mem.react.concede') && o.winners[0])
      add(
        `${nm(l.speaker)} conceded`,
        mem(o.winners[0], 'mutual-respect', `${nm(l.speaker)} admits ${nm(o.winners[0])} was better`, 'the day you admitted I was better', l.text, 45, {
          related: [l.speaker],
          emotion: 'proud',
          dialogue: l.text,
        }),
        // worth keeping between real rivals
        P[l.speaker].rivals.includes(o.winners[0]) || P[o.winners[0]].rivals.includes(l.speaker),
      );
  }

  // ---- running jokes: the first telling becomes the original incident
  if (refs?.jokeId) {
    const j = m.jokes.find((x) => x.id === refs.jokeId);
    if (j && !j.originalEpisode)
      add(
        'A running joke begins',
        mem(
          j.owner,
          'running-joke',
          resolveTitle(j.title, P[j.owner]),
          resolveTitle(j.title, P[j.owner]).replace(/^./, (c) => c.toLowerCase()),
          j.context,
          35,
          {
            dialogue: s.lines[0]?.text ?? '',
            emotion: s.lines[0]?.emotion ?? 'neutral',
            cooldown: j.cooldown,
            autoReference: false,
          },
        ),
      );
  }

  // ---- a hand-made event marked as a memory, an arc or a running joke
  if (ev) {
    if (ev.kinds.includes('memory'))
      add(
        'Marked as a permanent memory',
        mem(
          ev.character,
          ev.memoryCategory,
          `${nm(ev.character)}: ${ev.stakes || ev.line.replace(/^\[[a-z]+\]\s*/, '')}`,
          ev.stakes || 'that day',
          ev.line.replace(/^\[[a-z]+\]\s*/, ''),
          60,
          {
            origin: 'manual',
            permanent: true,
            dialogue: ev.line.replace(/^\[[a-z]+\]\s*/, ''),
            emotion: ev.emotion,
          },
        ),
      );
    if (ev.kinds.includes('joke'))
      out.newJokes.push({
        accept: true,
        reason: 'Marked as a running joke',
        joke: {
          id: `joke-${tag}`,
          owner: ev.character,
          chars: [ev.character],
          title: ev.stakes || ev.line.replace(/^\[[a-z]+\]\s*/, '').slice(0, 60),
          category: 'friendly',
          originalEpisode: inp.episode,
          originalDialogue: ev.line,
          context: ev.line.replace(/^\[[a-z]+\]\s*/, ''),
          variations: [[{ by: 'owner', text: ev.line }]],
          hook: ev.hook,
          cliff: '',
          lastUsed: inp.episode,
          uses: 1,
          variationUse: { '0': inp.episode },
          cooldown: 12,
          active: true,
        },
      });
  }

  // ---- arcs and relationships
  const arcs = arcProposals({
    episode: inp.episode,
    draftId: inp.draftId,
    memory: m,
    profiles: P,
    before,
    after,
    script: s,
    outcome: o,
    fulfilled: kept,
    newPromises,
    helped,
    now,
  });
  out.newArcs = arcs.newArcs;
  out.arcUpdates = arcs.arcUpdates;
  if (ev?.kinds.includes('arc')) {
    const a: StoryArc = {
      id: `arc-${tag}-c`,
      type: 'custom',
      title: `${nm(ev.character)}: ${ev.stakes || 'a new story'}`,
      character: ev.character,
      supporting: ev.responder ? [ev.responder] : [],
      startEpisode: inp.episode,
      stage: 0,
      stages: ['it begins', 'it develops', 'it ends'],
      objective: ev.line.replace(/^\[[a-z]+\]\s*/, ''),
      memoryIds: [],
      promiseId: '',
      stats: {},
      developments: [],
      completion: 'Resolved by hand in the Character Universe.',
      lastReferenced: inp.episode,
      status: 'active',
      resolvedEpisode: 0,
      outcome: '',
      major: true,
      createdAt: now,
      log: [{ episode: inp.episode, note: 'Story arc begins.' }],
    };
    out.newArcs.push({ accept: true, reason: 'Marked as a new story arc', arc: a });
  }
  for (const a of out.newArcs) {
    // the memory that started an arc belongs to it
    const starter = out.memories.find((x) => x.memory.character === a.arc.character && (x.memory.promiseId === a.arc.promiseId || !a.arc.promiseId));
    if (starter && !starter.memory.arcId) {
      starter.memory.arcId = a.arc.id;
      a.arc.memoryIds.push(starter.memory.id);
    }
  }
  out.relationships = relationshipChanges(m, s, o, inp.ending);
  return out;
}

function ordinal(n: number): string {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

const rankOf = (o: RaceOutcome, k: CharKey) => o.powerRanking.find((r) => r.who === k)?.rank ?? 0;

function resolveTitle(t: string, p: CharacterProfile): string {
  const pet = p.pets.find((x) => x.enabled && x.name.trim())?.name ?? 'the pet';
  return t.replace('{pet}', pet);
}

/** what the episode used (always recorded) and the accepted proposals; idempotent (existing ids are skipped) */
export function applyEpisodeMemory(m: MemoryState, prop: MemoryProposals | null, script: EpisodeScript, episode: number, episodeId: string): void {
  const refs = script.memory;
  // ---- usage of what the story referred to
  if (refs) {
    for (const id of refs.memoryIds) {
      const x = m.memories.find((v) => v.id === id);
      if (x && x.lastReferenced !== episode) {
        x.lastReferenced = episode;
        x.references++;
      }
    }
    for (const id of [refs.promiseId, refs.supportPromiseId]) {
      const p = id ? m.promises.find((v) => v.id === id) : undefined;
      if (p) p.lastReferenced = episode;
    }
    const arc = refs.arcId ? m.arcs.find((v) => v.id === refs.arcId) : undefined;
    if (arc) arc.lastReferenced = episode;
    const j = refs.jokeId ? m.jokes.find((v) => v.id === refs.jokeId) : undefined;
    if (j && j.lastUsed !== episode) {
      j.lastUsed = episode;
      j.uses++;
      if (refs.jokeVariation >= 0) j.variationUse[String(refs.jokeVariation)] = episode;
      if (!j.originalEpisode) {
        j.originalEpisode = episode;
        j.originalDialogue = script.lines.map((l) => l.text).join(' / ');
      }
    }
    const ev = refs.eventId ? m.events.find((v) => v.id === refs.eventId) : undefined;
    if (ev && ev.status === 'queued') {
      ev.status = 'used';
      ev.usedEpisode = episode;
    }
    if (refs.pair && m.relationships[refs.pair]) m.relationships[refs.pair].lastFeatured = episode;
    for (const id of refs.audienceIds) {
      const a = m.audience.find((v) => v.id === id);
      if (a && !a.usedIn.includes(episode)) a.usedIn.push(episode);
    }
  }
  if (script.responder) {
    const k = pairKey(script.focus, script.responder);
    if (m.relationships[k] && script.memory?.pair === k) m.relationships[k].lastFeatured = episode;
  }
  // what was chosen by hand for this episode is done
  m.next = { memoryId: '', eventId: '', jokeId: '', arcId: '', promiseId: '' };
  if (!prop) return;
  // ---- accepted proposals
  const fix = <T extends { sourceEpisodeId?: string }>(x: T): T => ({ ...x, sourceEpisodeId: episodeId });
  for (const p of prop.newPromises) if (p.accept && !m.promises.some((v) => v.id === p.promise.id)) m.promises.push(fix(p.promise));
  for (const x of prop.memories) {
    if (!x.accept || m.memories.some((v) => v.id === x.memory.id)) continue;
    // a memory about a promise that was not accepted does not point at it
    const mm = fix(x.memory);
    if (mm.promiseId && !m.promises.some((p) => p.id === mm.promiseId)) mm.promiseId = '';
    m.memories.push(mm);
    for (const r of mm.related) {
      const k = pairKey(mm.character, r);
      const rel = m.relationships[k];
      if (
        rel &&
        (mm.category.startsWith('mutual') || ['helping', 'encouragement', 'memorable-race', 'historic-rivalry', 'friendship-moment', 'shared-celebration'].includes(mm.category)) &&
        !rel.shared.includes(mm.id)
      )
        rel.shared.push(mm.id);
    }
  }
  for (const u of prop.memoryUpdates) {
    const x = u.accept ? m.memories.find((v) => v.id === u.id) : undefined;
    if (x && x.status !== 'disabled') {
      x.status = u.status;
      if (u.status === 'resolved') x.needsResolution = false;
    }
  }
  for (const u of prop.promiseUpdates) {
    const p = u.accept ? m.promises.find((v) => v.id === u.id) : undefined;
    if (!p || !isOpen(p)) continue;
    p.status = u.status;
    if (u.status === 'fulfilled') p.fulfilledEpisode = episode;
    if (!p.progress.some((g) => g.episode === episode)) p.progress.push({ episode, note: u.note });
    for (const x of prop.memories) if (x.accept && x.memory.promiseId === p.id && !p.memoryIds.includes(x.memory.id)) p.memoryIds.push(x.memory.id);
  }
  for (const a of prop.newArcs) {
    if (!a.accept || m.arcs.some((v) => v.id === a.arc.id)) continue;
    // a promise arc needs its promise (not accepted = no arc)
    if (a.arc.promiseId && !m.promises.some((p) => p.id === a.arc.promiseId)) continue;
    m.arcs.push(structuredClone(a.arc));
  }
  for (const u of prop.arcUpdates) {
    const a = u.accept ? m.arcs.find((v) => v.id === u.id) : undefined;
    if (!a || a.status === 'resolved' || a.status === 'cancelled' || a.log.some((l) => l.episode === episode)) continue;
    a.stage = u.stage;
    a.status = u.status;
    a.log.push({ episode, note: u.note });
    if (u.status === 'resolved') {
      a.resolvedEpisode = episode;
      a.outcome = u.note;
      // a finished storyline is remembered for good
      m.memories.push({
        id: `mem-arc-${a.id}`,
        sourceEpisodeId: episodeId,
        sourceEpisode: episode,
        character: a.character,
        related: a.supporting,
        people: [],
        category: 'storyline',
        title: `${a.title}: ${u.note}`,
        phrase: a.title.replace(/^[^:]+:\s*/, '').replace(/^./, (c) => c.toLowerCase()),
        description: `Story arc from episode ${a.startEpisode} to ${episode}. ${u.note}`,
        dialogue: '',
        emotion: 'proud',
        importance: 80,
        createdAt: Date.now(),
        storyDate: '',
        lastReferenced: 0,
        references: 0,
        cooldown: 0,
        status: 'resolved',
        arcId: a.id,
        promiseId: a.promiseId,
        autoReference: true,
        permanent: true,
        needsResolution: false,
        origin: 'auto',
      });
    }
  }
  for (const r of prop.relationships) if (r.accept) applyRelationshipChange(m, r.pair, r.changes, episode, r.kind, r.note);
  for (const j of prop.newJokes) if (j.accept && !m.jokes.some((v) => v.id === j.joke.id)) m.jokes.push(j.joke as RunningJoke);
  promotePlanned(m);
  // old, minor, non-permanent memories are archived (still available for an occasional callback)
  for (const x of m.memories) if (x.status === 'active' && !x.permanent && x.importance < 40 && episode - Math.max(x.sourceEpisode, x.lastReferenced) > 60) x.status = 'archived';
}
