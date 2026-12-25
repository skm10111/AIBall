/**
 * Smart Power Grid episode workflow (button-driven, one episode at a time):
 *  1 overview → 2 story mode → 3 generate script → 4 edit → 5 approve script → 6 simulate (result frozen) →
 *  7 ending generated from the result → 8 edit ending / cliffhanger / titles → 9 approve → 10 background render →
 *  11 validate the video → 12 commit history, statistics, dialogue usage and cliffhangers (once) →
 *  13 retention (oldest Smart video file only) → 14 completed panel (Drive upload on request, next episode).
 *
 * Cliffhangers: pending → reserved (by the draft that continues it) → consumed (only after a validated render and
 * commit) or cancelled (superseded by a newer one). Cancel, regenerate and failures put a reservation back to pending.
 *
 * Character memory: the story reads memories, promises, arcs, relationships and running jokes; after the race the
 * episode proposes memory changes (reviewed with the ending). They are written in the same atomic commit as the race
 * history, only after a validated render, once per draft: a failed, cancelled or retried render adds nothing.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { generateEnding, cliffOptions, statsAfter, verifyCliffhanger } from '../../src/smart/engine/ending';
import { episodeDuration, episodeExport, episodeSettings } from '../../src/smart/engine/render';
import { betOnCard, buildSpec, validateEpisodeText } from '../../src/smart/engine/spec';
import { computeStats } from '../../src/smart/engine/stats';
import { BET_SHARE_BREAK, generateStory, makeLine, regenerateLine, retime, type StoryInput } from '../../src/smart/engine/story';
import { normalize, openingShape } from '../../src/smart/engine/text';
import { allNames } from '../../src/smart/engine/dialogue';
import { entry } from '../../src/smart/library';
import { applyEpisodeMemory, emptyProposals, proposeMemories } from '../../src/smart/memory/propose';
import { continuityProblems } from '../../src/smart/memory/validate';
import { allSummaries } from '../../src/smart/memory/relationships';
import { REL_DIMS, MEMORY_STATUSES, PROMISE_STATUSES, ARC_STATUSES, type MemoryProposals } from '../../src/smart/memory/types';
import { defaultProfiles } from '../../src/smart/profiles';
import {
  CHAR_KEYS,
  EMOTIONS,
  EMOTION_ACTION,
  EMOTION_MOOD,
  LINE_SOUNDS,
  TITLE_MAX,
  ACTIONS,
  type CharacterProfile,
  type CharKey,
  type Cliffhanger,
  type EpisodeEnding,
  type EpisodeFormat,
  type EpisodeRecord,
  type EpisodeScript,
  type ScriptLine,
  type SmartEpisodeSpec,
  type SmartSettings,
  type StoryCategory,
} from '../../src/smart/types';
import type { RenderRequest } from '../../src/types/settings';
import type { ProbeResult } from '../ffmpeg/ffmpeg';
import type { RenderJob } from '../rendering/jobs';
import type { UploadJob } from '../google-drive/uploads';
import type { SimulatedEpisode } from './simulate';
import { formatOf, SmartStore, type Draft, type Universe } from './store';
import { breakLinesSeconds, generateBreak } from '../../src/smart/engine/breakRoom';
import { BREAK_LINES_SECONDS, BREAK_ROOM } from '../../src/smart/engine/breakTiming';
import { addLineSounds } from '../../src/smart/engine/sfx';
import { HOOK_MEMORY } from '../../src/simulations/smart-power-grid/hookDirector';
import { rollbackUniverse, snapshotFits } from './rollback';

export const SMART_FOLDER = 'smart-power-grid';
export const SMART_FILE_RE = /^power-quest-smart-\d{6}-\d{4}-\d{2}-\d{2}-\d{6}\.mp4$/;
const MAX_LINES = 8;
const LINE_MAX = 90;

export interface SmartDeps {
  store: SmartStore;
  outputDir: () => string;
  simulate: (spec: SmartEpisodeSpec, seed: number, aspect: SmartSettings['aspect'], duration: number) => Promise<SimulatedEpisode>;
  /** how many races are simulated for an episode; the most exciting one is used (default 1) */
  raceChoices?: number;
  startRender: (req: RenderRequest, opts: { filePath: string; onEnd: (job: RenderJob) => void }) => RenderJob;
  cancelRender: (id: string) => boolean;
  probe: (file: string) => ProbeResult;
  uploads: { start: (file: string, opts?: { force?: boolean }) => UploadJob; get: (id: string) => UploadJob | undefined };
  driveConnected: () => boolean;
  notify?: (event: string, data: unknown) => void;
  now?: () => Date;
}

export class SmartError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** what is wrong with a rendered file ('' = nothing): it must exist, be H.264 + AAC and have the expected length */
export function videoProblem(probe: SmartDeps['probe'], file: string, want: number): string {
  if (!fs.existsSync(file)) return 'The video file is missing.';
  const pr = probe(file);
  if (pr.videoCodec !== 'h264') return `Unexpected video codec ${pr.videoCodec}.`;
  if (pr.audioCodec !== 'aac') return 'The video has no AAC audio track.';
  if (!(pr.width > 0 && pr.height > 0)) return 'The video has no picture.';
  if (pr.duration < 20) return `The video is only ${pr.duration.toFixed(1)} s long.`;
  if (Math.abs(pr.duration - want) > 1.5) return `The video is ${pr.duration.toFixed(1)} s, expected about ${want.toFixed(1)} s: the race may not match the frozen result.`;
  return '';
}

/** a story format with only valid changes applied */
function mergeFormat(cur: EpisodeFormat, patch: Partial<EpisodeFormat>): EpisodeFormat {
  const flag = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  const text = typeof patch.titleText === 'string' ? patch.titleText.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : cur.titleText;
  return {
    startStory: flag(patch.startStory, cur.startStory),
    midStory: flag(patch.midStory, cur.midStory),
    title: flag(patch.title, cur.title),
    titleText: text,
    quickPace: flag(patch.quickPace, cur.quickPace !== false),
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function smartFileName(episode: number, d: Date): string {
  return `power-quest-smart-${pad(episode, 6)}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.mp4`;
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export class SmartService {
  private busy = '';

  constructor(private deps: SmartDeps) {}

  get store(): SmartStore {
    return this.deps.store;
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  smartDir(): string {
    return path.join(this.deps.outputDir(), SMART_FOLDER);
  }

  private notify(): void {
    this.deps.notify?.('smart', { at: Date.now() });
  }

  private nextNumber(u: Universe): number {
    return u.episodes.reduce((m, e) => Math.max(m, e.number), 0) + 1;
  }

  private draftOrThrow(): Draft {
    const d = this.store.readDraft();
    if (!d || d.stage === 'completed') throw new SmartError('No episode in progress. Start one with Generate Episode Script.');
    return d;
  }

  private saveDraft(d: Draft): Draft {
    this.store.writeDraft(d);
    this.notify();
    return d;
  }

  private storyInput(u: Universe, d: Draft, cliff: Cliffhanger | null, extra: Partial<StoryInput> = {}): StoryInput {
    return {
      episode: d.episode,
      history: u.episodes,
      profiles: u.profiles,
      usage: u.usage,
      settings: u.settings,
      cliffhanger: cliff,
      date: localDate(this.now()),
      seed: (d.seed ^ Math.imul(d.nonce + 1, 0x9e3779b1)) >>> 0,
      memory: u.memory,
      ...(formatOf(d).startStory ? {} : { betShare: BET_SHARE_BREAK }),
      ...extra,
    };
  }

  // ---- overview ---------------------------------------------------------------------------------------------------

  overview() {
    const u = this.store.read();
    this.syncUploads(u);
    const stats = computeStats(u.episodes);
    const draft = this.store.readDraft();
    const kept = u.episodes.filter((e) => !e.videoDeleted).sort((a, b) => a.number - b.number);
    const retention = u.settings.retention;
    // the video the next completed episode would remove
    const nextToGo = kept.length >= retention ? kept[0] : null;
    const pending = u.cliffhangers.filter((c) => c.status === 'pending' || c.status === 'reserved').sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
    return {
      episodeCount: u.episodes.length,
      nextEpisode: this.nextNumber(u),
      previous: stats.previous ? light(stats.previous) : null,
      stats,
      wins: Object.fromEntries(CHAR_KEYS.map((k) => [k, stats.chars[k].wins])),
      episodes: [...u.episodes].sort((a, b) => b.number - a.number).map(light),
      pendingCliffhanger: pending,
      profiles: u.profiles,
      settings: u.settings,
      memory: u.memory,
      relationshipSummaries: allSummaries(u.memory),
      draft,
      retention: {
        keep: retention,
        kept: kept.length,
        nextToDelete: nextToGo ? { number: nextToGo.number, file: nextToGo.videoFile, uploaded: nextToGo.drive.status === 'done' } : null,
      },
      driveConnected: this.deps.driveConnected(),
      busy: this.busy,
    };
  }

  episode(id: string): EpisodeRecord {
    const e = this.store.read().episodes.find((x) => x.id === id || String(x.number) === id);
    if (!e) throw new SmartError('Episode not found', 404);
    return e;
  }

  // ---- script ---------------------------------------------------------------------------------------------------

  /** generates (or regenerates) the opening script; starts a draft when none is open */
  generateScript(opts: { mode?: 'smart' | 'manual'; category?: StoryCategory } = {}): Draft {
    const u = this.store.read();
    let d = this.store.readDraft();
    if (d && d.stage === 'rendering') throw new SmartError('The episode is rendering. Cancel the render first.');
    if (d && d.outcome && d.stage !== 'completed')
      throw new SmartError('The race has been simulated and the result is frozen. Use Regenerate Race (with confirmation) to change the opening.');
    if (!d || d.stage === 'completed') d = this.freshDraft(u);
    else d.nonce++;
    const mode = opts.mode ?? d.script?.mode ?? 'smart';
    // release this draft's cliffhanger reservation; the new script may reserve one again
    this.releaseCliff(d.id);
    const u2 = this.store.read();
    if (mode === 'manual') {
      const focus = d.script?.focus ?? 'rex';
      const other = CHAR_KEYS.find((k) => k !== focus)!;
      const lines = [focus, other, focus].map((k, i) => makeLine(d!.episode, i + 1, k, '', 'neutral', ''));
      d.script = retime({
        mode: 'manual',
        category: 'manual',
        focus,
        lines,
        hook: '',
        cliffhangerId: '',
        eventId: '',
        seconds: 0,
        seed: d.seed,
        stakes: '',
        responder: other,
        responseKind: '',
        facts: {},
      });
    } else {
      const cliff = this.pendingCliff(u2);
      d.script = generateStory(this.storyInput(u2, d, cliff, opts.category ? { category: opts.category } : {}));
      if (d.script.cliffhangerId) this.reserveCliff(d.script.cliffhangerId, d.id);
    }
    d.scriptApproved = false;
    d.stage = 'script';
    return this.saveDraft(d);
  }

  private freshDraft(u: Universe): Draft {
    const seed = crypto.randomBytes(4).readUInt32LE(0) % 1_000_000;
    return {
      id: crypto.randomBytes(6).toString('hex'),
      episode: this.nextNumber(u),
      createdAt: Date.now(),
      stage: 'script',
      script: null,
      scriptApproved: false,
      seed,
      aspect: u.settings.aspect,
      format: { ...u.settings.format },
      outcome: null,
      race: null,
      ending: null,
      endingApproved: false,
      render: null,
      completedEpisodeId: '',
      nonce: 0,
    };
  }

  /**
   * where the story is told and the opening title. The story options change the timeline, so they are frozen with the
   * race; the title is only drawn on top and can change until the render starts.
   */
  updateFormat(patch: Partial<EpisodeFormat>): Draft {
    const d = this.draftOrThrow();
    if (d.stage === 'rendering') throw new SmartError('The episode is rendering.');
    const cur = formatOf(d);
    const next = mergeFormat(cur, patch);
    if (d.outcome && (next.startStory !== cur.startStory || next.midStory !== cur.midStory || (next.quickPace !== false) !== (cur.quickPace !== false)))
      throw new SmartError('The race is already simulated with this story placement. Use Regenerate Race to change it.');
    d.format = next;
    return this.saveDraft(d);
  }

  /** saves an edited script (text, speakers, emotions, order, added / removed lines, hook) */
  updateScript(patch: Partial<EpisodeScript>): Draft {
    const d = this.draftOrThrow();
    if (d.outcome) throw new SmartError('The race result is frozen; the opening cannot change without Regenerate Race.');
    if (!d.script) throw new SmartError('Generate a script first.');
    const cur = d.script;
    const lines = (patch.lines ?? cur.lines).slice(0, MAX_LINES).map((l, i) =>
      this.cleanLine(
        l,
        d.episode,
        i,
        cur.lines.find((x) => x.id === l.id),
      ),
    );
    const focus = patch.focus && CHAR_KEYS.includes(patch.focus) ? patch.focus : cur.focus;
    const mode = patch.mode === 'manual' || patch.mode === 'smart' ? patch.mode : cur.mode;
    d.script = retime({
      ...cur,
      mode,
      focus,
      lines,
      hook: typeof patch.hook === 'string' ? patch.hook.slice(0, 80) : cur.hook,
      stakes: typeof patch.stakes === 'string' ? patch.stakes.slice(0, 60) : cur.stakes,
    });
    d.scriptApproved = false;
    return this.saveDraft(d);
  }

  private cleanLine(l: Partial<ScriptLine>, episode: number, i: number, before?: ScriptLine): ScriptLine {
    const speaker = CHAR_KEYS.includes(l.speaker as CharKey) ? (l.speaker as CharKey) : 'rex';
    const emotion = EMOTIONS.includes(l.emotion as never) ? l.emotion! : 'neutral';
    const text = String(l.text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, LINE_MAX);
    const base = makeLine(episode, i + 1, speaker, text, emotion, '');
    // a library line keeps its id only while its speaker and text are unchanged (usage counts it then)
    const keepId = before && before.dialogueId && before.text === text && before.speaker === speaker ? before.dialogueId : '';
    return {
      ...base,
      id: l.id && typeof l.id === 'string' ? l.id.slice(0, 40) : base.id,
      action: ACTIONS.includes(l.action as never) ? l.action! : EMOTION_ACTION[emotion],
      expression: l.expression && Object.values(EMOTION_MOOD).includes(l.expression) ? l.expression : EMOTION_MOOD[emotion],
      sound: LINE_SOUNDS.includes(l.sound as never) ? l.sound! : '',
      dialogueId: keepId,
    };
  }

  regenerateLine(index: number): Draft {
    const d = this.draftOrThrow();
    if (d.outcome) throw new SmartError('The race result is frozen; the opening cannot change without Regenerate Race.');
    if (!d.script) throw new SmartError('Generate a script first.');
    const u = this.store.read();
    d.nonce++;
    d.script = regenerateLine(d.script, index, this.storyInput(u, d, null), d.nonce);
    d.scriptApproved = false;
    return this.saveDraft(d);
  }

  approveScript(): Draft {
    const d = this.draftOrThrow();
    if (!d.script) throw new SmartError('Generate a script first.');
    const errs = validateEpisodeText(d.script);
    if (d.script.lines.some((l) => !l.text.trim())) errs.push('Every line needs text (remove empty lines).');
    if (formatOf(d).startStory && d.script.seconds > 30) errs.push(`The opening is ${d.script.seconds.toFixed(1)} s; keep it under 30 s (10–15 s is best).`);
    errs.push(...this.continuity(this.store.read(), d, false));
    if (errs.length) throw new SmartError(errs.join(' '));
    d.scriptApproved = true;
    return this.saveDraft(d);
  }

  // ---- race -------------------------------------------------------------------------------------------------------

  /** simulates the race once; the result is frozen and the ending is written from it */
  async simulate(): Promise<Draft> {
    const d = this.draftOrThrow();
    if (!d.script || !d.scriptApproved) throw new SmartError('Approve the script first.');
    if (d.outcome) return d;
    if (this.busy) throw new SmartError(`Busy: ${this.busy}`);
    this.busy = 'simulating the race';
    this.notify();
    try {
      const format = formatOf(d);
      const duration = episodeDuration(d.script.seconds, format, betOnCard(d.script, format) && !format.midStory);
      const placeholder = this.placeholderEnding(d);
      const recentHooks = this.recentHooks(this.store.read());
      const spec = buildSpec(d.episode, d.script, placeholder, recentHooks, format, this.champion());
      // several complete, real races; the choice looks at the drama, never at who wins
      // (the short race is quick to simulate, and its last second is all it has: more to choose from)
      const tries = format.quickPace === false ? 1 : Math.max(1, this.deps.raceChoices ?? 1) * (spec.sprint && (this.deps.raceChoices ?? 1) > 1 ? 3 : 1);
      const seeds = Array.from({ length: tries }, (_, k) => (d.seed + k * 104_729) % 1_000_000);
      const races: PromiseSettledResult<SimulatedEpisode>[] = [];
      // a few at a time, so the computer stays usable
      for (let i = 0; i < tries; i += 3) races.push(...(await Promise.allSettled(seeds.slice(i, i + 3).map((s) => this.deps.simulate(spec, s, d.aspect, duration)))));
      let pick = -1;
      races.forEach((r, k) => {
        if (r.status !== 'fulfilled') return;
        const best = pick < 0 ? null : (races[pick] as PromiseFulfilledResult<SimulatedEpisode>).value;
        if (!best || (r.value.drama ?? 0) > (best.drama ?? 0)) pick = k;
      });
      if (pick < 0) throw (races[0] as PromiseRejectedResult).reason;
      const sim = (races[pick] as PromiseFulfilledResult<SimulatedEpisode>).value;
      if (format.startStory && sim.sceneLines < d.script.lines.filter((l) => l.text.trim()).length)
        throw new SmartError('The opening did not fit the episode. Shorten it and try again.');
      const fresh = this.store.readDraft();
      if (!fresh || fresh.id !== d.id) throw new SmartError('The draft changed while simulating.');
      fresh.seed = seeds[pick];
      fresh.outcome = sim.outcome;
      fresh.race = { resultTime: sim.resultTime, videoSeconds: sim.videoSeconds, duration, sceneLines: sim.sceneLines, hook: sim.hook ?? null, recentHooks };
      const u = this.store.read();
      fresh.ending = this.writeEnding(u, fresh);
      fresh.proposals = this.propose(u, fresh);
      fresh.endingApproved = false;
      fresh.stage = 'ending';
      return this.saveDraft(fresh);
    } finally {
      this.busy = '';
      this.notify();
    }
  }

  /** hook types of the latest episodes, newest first (episodes without a hook are skipped) */
  private recentHooks(u: Universe): string[] {
    return [...u.episodes]
      .sort((a, b) => b.number - a.number)
      .map((e) => e.hookType ?? '')
      .filter(Boolean)
      .slice(0, HOOK_MEMORY);
  }

  /** who won the latest episode, and how many in a row (null = no history, or a shared win) */
  private champion(): { who: CharKey; streak: number } | null {
    const s = computeStats(this.store.read().episodes);
    const w = s.previous?.outcome.winners ?? [];
    return w.length === 1 ? { who: w[0], streak: s.chars[w[0]].winStreak } : null;
  }

  private placeholderEnding(d: Draft): EpisodeEnding {
    return {
      victory: [],
      reaction: [],
      cliffhanger: { text: '', speaker: d.script!.focus, emotion: 'neutral', key: '', category: 'manual', chars: [], stats: {} },
      titles: [],
      title: '',
      description: '',
      hashtags: [],
    };
  }

  /** forgets the frozen result (confirmation required): the opening can be edited and the race simulated again */
  regenerateRace(confirm: boolean, newSeed = true): Draft {
    if (!confirm) throw new SmartError('Regenerate Race replaces the race result. Confirm to continue.');
    const d = this.draftOrThrow();
    if (d.stage === 'rendering') throw new SmartError('The episode is rendering. Cancel the render first.');
    d.outcome = null;
    d.race = null;
    d.ending = null;
    d.proposals = null;
    d.endingApproved = false;
    d.render = null;
    if (newSeed) d.seed = (d.seed + 7919 * (d.nonce + 1)) % 1_000_000;
    d.nonce++;
    d.stage = 'script';
    d.scriptApproved = false;
    return this.saveDraft(d);
  }

  // ---- ending -----------------------------------------------------------------------------------------------------

  private writeEnding(u: Universe, d: Draft): EpisodeEnding {
    const format = formatOf(d);
    const seed = (d.seed ^ (d.nonce * 2654435761)) >>> 0;
    const base = { episode: d.episode, outcome: d.outcome!, profiles: u.profiles, usage: u.usage, settings: u.settings, seed };
    // a story that is told nowhere in the video is not paid off either: the ending is about the race alone
    const heard = format.startStory || format.midStory || betOnCard(d.script!, format);
    const script = heard ? d.script! : { ...d.script!, thread: null, stakes: '', responder: '' as const, responseKind: '' };
    const ending = generateEnding({ ...base, history: u.episodes, script, memory: u.memory });
    ending.victory = addLineSounds(ending.victory, u.profiles);
    ending.reaction = addLineSounds(ending.reaction, u.profiles);
    if (format.midStory) ending.breakRoom = generateBreak({ ...base, script, format, ending: [...ending.victory, ...ending.reaction] });
    return ending;
  }

  /** memory changes this episode suggests (from the approved opening, the frozen result and the ending) */
  private propose(u: Universe, d: Draft): MemoryProposals {
    if (!u.memory.settings.autoPropose && !d.script?.memory?.eventId) return emptyProposals();
    return proposeMemories({
      episode: d.episode,
      draftId: d.id,
      date: localDate(this.now()),
      history: u.episodes,
      script: d.script!,
      outcome: d.outcome!,
      ending: d.ending!,
      profiles: u.profiles,
      memory: u.memory,
    });
  }

  /** what the opening (and the ending, after the race) claims, checked against history, profiles and memory */
  private continuity(u: Universe, d: Draft, withEnding: boolean): string[] {
    const before = computeStats(u.episodes);
    const opener = d.script?.lines[0]?.dialogueId ? entry(d.script.lines[0].dialogueId) : undefined;
    const ev = d.script?.memory?.eventId ? u.memory.events.find((e) => e.id === d.script!.memory!.eventId) : undefined;
    return continuityProblems({
      script: d.script!,
      ending: withEnding ? d.ending : null,
      profiles: u.profiles,
      memory: u.memory,
      history: u.episodes,
      before,
      after: withEnding && d.outcome ? statsAfter(u.episodes, d.episode, d.outcome) : undefined,
      outcome: d.outcome,
      makesPromise: !!opener?.promise || !!ev?.promise,
    });
  }

  /** accept / reject / edit the proposed memory changes before approving the ending */
  updateProposals(patch: Partial<MemoryProposals>): Draft {
    const d = this.draftOrThrow();
    if (!d.proposals) throw new SmartError('Simulate the race first.');
    if (d.stage === 'rendering') throw new SmartError('The episode is rendering.');
    const p = d.proposals;
    const str = (v: unknown, n: number, def: string) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : def);
    const take = <T extends { accept: boolean }>(cur: T[], next: unknown, edit?: (c: T, n: Record<string, unknown>) => void) => {
      if (!Array.isArray(next)) return;
      cur.forEach((c, i) => {
        const n = next[i] as Record<string, unknown> | undefined;
        if (!n) return;
        if (typeof n.accept === 'boolean') c.accept = n.accept;
        edit?.(c, n);
      });
    };
    take(p.memories, patch.memories, (c, n) => {
      const m = (n.memory ?? {}) as Record<string, unknown>;
      c.memory.title = str(m.title, 120, c.memory.title) || c.memory.title;
      c.memory.phrase = str(m.phrase, 80, c.memory.phrase) || c.memory.phrase;
      c.memory.description = str(m.description, 500, c.memory.description);
      if (Number.isFinite(Number(m.importance))) c.memory.importance = Math.max(0, Math.min(100, Math.round(Number(m.importance))));
      if (MEMORY_STATUSES.includes(m.status as never)) c.memory.status = m.status as never;
      if (typeof m.permanent === 'boolean') c.memory.permanent = m.permanent;
      if (typeof m.autoReference === 'boolean') c.memory.autoReference = m.autoReference;
    });
    take(p.memoryUpdates, patch.memoryUpdates);
    take(p.newPromises, patch.newPromises, (c, n) => {
      const q = (n.promise ?? {}) as Record<string, unknown>;
      c.promise.what = str(q.what, 60, c.promise.what) || c.promise.what;
      c.promise.recipient = str(q.recipient, 40, c.promise.recipient) || c.promise.recipient;
    });
    take(p.promiseUpdates, patch.promiseUpdates, (c, n) => {
      if (PROMISE_STATUSES.includes(n.status as never)) c.status = n.status as never;
    });
    take(p.newArcs, patch.newArcs, (c, n) => {
      const a = (n.arc ?? {}) as Record<string, unknown>;
      c.arc.title = str(a.title, 100, c.arc.title) || c.arc.title;
    });
    take(p.arcUpdates, patch.arcUpdates, (c, n) => {
      if (ARC_STATUSES.includes(n.status as never)) c.status = n.status as never;
    });
    take(p.relationships, patch.relationships);
    take(p.newJokes, patch.newJokes);
    for (const r of p.relationships) for (const k of Object.keys(r.changes)) if (!REL_DIMS.includes(k as never)) delete (r.changes as Record<string, number>)[k];
    d.endingApproved = false;
    return this.saveDraft(d);
  }

  regenerateEnding(): Draft {
    const d = this.draftOrThrow();
    if (!d.outcome) throw new SmartError('Simulate the race first.');
    if (d.stage === 'rendering') throw new SmartError('The episode is rendering.');
    d.nonce++;
    const u = this.store.read();
    d.ending = this.writeEnding(u, d);
    d.proposals = this.propose(u, d);
    d.endingApproved = false;
    d.stage = 'ending';
    return this.saveDraft(d);
  }

  /** another cliffhanger the statistics support (different from the current one when possible) */
  regenerateCliffhanger(): Draft {
    const d = this.draftOrThrow();
    if (!d.outcome || !d.ending) throw new SmartError('Simulate the race first.');
    const u = this.store.read();
    const after = statsAfter(u.episodes, d.episode, d.outcome);
    const inp = {
      episode: d.episode,
      history: u.episodes,
      script: d.script!,
      outcome: d.outcome,
      profiles: u.profiles,
      usage: u.usage,
      settings: u.settings,
      seed: d.seed,
      memory: u.memory,
    };
    const opts = cliffOptions(inp, after).filter((c) => verifyCliffhanger(c, after, d.outcome!, u.memory));
    if (!opts.length) throw new SmartError('No other cliffhanger fits this result.');
    const cur = d.ending.cliffhanger.key;
    const i = opts.findIndex((c) => c.key === cur);
    const next = opts[(i + 1) % opts.length];
    d.ending.cliffhanger = { text: next.text, speaker: next.speaker, emotion: next.emotion, key: next.key, category: next.category, chars: next.chars, stats: next.stats };
    d.endingApproved = false;
    return this.saveDraft(d);
  }

  updateEnding(patch: Partial<EpisodeEnding>): Draft {
    const d = this.draftOrThrow();
    if (!d.ending) throw new SmartError('Simulate the race first.');
    if (d.stage === 'rendering') throw new SmartError('The episode is rendering.');
    const e = d.ending;
    const lines = (arr: unknown, before: ScriptLine[], max = 2, seq = 100) =>
      Array.isArray(arr)
        ? (arr as Partial<ScriptLine>[]).slice(0, max).map((l, i) =>
            this.cleanLine(
              l,
              d.episode,
              seq + i,
              before.find((x) => x.id === l.id),
            ),
          )
        : before;
    const ch = patch.cliffhanger;
    const cliffText = ch && typeof ch.text === 'string' ? ch.text.replace(/\s+/g, ' ').trim().slice(0, 110) : e.cliffhanger.text;
    d.ending = {
      ...e,
      victory: lines(patch.victory, e.victory),
      reaction: lines(patch.reaction, e.reaction),
      ...(formatOf(d).midStory ? { breakRoom: lines(patch.breakRoom, e.breakRoom ?? [], 6, 200) } : {}),
      cliffhanger: {
        ...e.cliffhanger,
        text: cliffText,
        speaker: ch && CHAR_KEYS.includes(ch.speaker as CharKey) ? (ch.speaker as CharKey) : e.cliffhanger.speaker,
        emotion: ch && EMOTIONS.includes(ch.emotion as never) ? ch.emotion! : e.cliffhanger.emotion,
        // a hand-written question is not statistics-checked
        ...(cliffText !== e.cliffhanger.text ? { key: `custom:${normalize(cliffText).slice(0, 40)}`, stats: {} } : {}),
      },
      titles: Array.isArray(patch.titles) ? patch.titles.map((t) => String(t).slice(0, 100)).slice(0, 3) : e.titles,
      title: typeof patch.title === 'string' ? patch.title.slice(0, 100) : e.title,
      description: typeof patch.description === 'string' ? patch.description.slice(0, 4000) : e.description,
      hashtags: Array.isArray(patch.hashtags)
        ? patch.hashtags
            .map((h) => String(h).replace(/\s+/g, ''))
            .filter(Boolean)
            .slice(0, 15)
        : e.hashtags,
    };
    d.endingApproved = false;
    return this.saveDraft(d);
  }

  approveEnding(): Draft {
    const d = this.draftOrThrow();
    if (!d.script || !d.ending || !d.outcome) throw new SmartError('Simulate the race first.');
    const errs = validateEpisodeText(d.script, d.ending);
    if (!d.ending.cliffhanger.text.trim()) errs.push('The cliffhanger needs text.');
    if (!d.ending.title.trim()) errs.push('Choose a title.');
    if (formatOf(d).midStory) {
      const br = (d.ending.breakRoom ?? []).filter((l) => l.text.trim());
      const secs = breakLinesSeconds(br);
      if (!br.length) errs.push('The break room needs at least one line.');
      else if (secs > BREAK_LINES_SECONDS) errs.push(`The break room lasts ${BREAK_ROOM} s, but its lines need ${secs.toFixed(1)} s. Shorten or remove one.`);
    }
    errs.push(...this.continuity(this.store.read(), d, true));
    if (errs.length) throw new SmartError(errs.join(' '));
    d.endingApproved = true;
    return this.saveDraft(d);
  }

  // ---- render -----------------------------------------------------------------------------------------------------

  renderRequest(d: Draft): RenderRequest {
    const spec = buildSpec(d.episode, d.script!, d.ending!, d.race?.recentHooks ?? [], formatOf(d), this.champion());
    return { template: 'power-quest', settings: episodeSettings(spec, d.seed), export: episodeExport(d.aspect, d.race!.duration) };
  }

  /** starts the background render (also Retry: the same request renders the same video) */
  render(): Draft {
    const d = this.draftOrThrow();
    if (!d.outcome || !d.race || !d.ending) throw new SmartError('Simulate the race first.');
    if (!d.endingApproved) throw new SmartError('Approve the ending first.');
    if (d.stage === 'rendering') throw new SmartError('Already rendering.');
    // keep the cliffhanger this episode continues reserved while rendering
    if (d.script?.cliffhangerId) this.reserveCliff(d.script.cliffhangerId, d.id);
    const dir = this.smartDir();
    fs.mkdirSync(dir, { recursive: true });
    const fileName = smartFileName(d.episode, this.now());
    const filePath = path.join(dir, fileName);
    const job = this.deps.startRender(this.renderRequest(d), { filePath, onEnd: (j) => void this.onRenderEnd(d.id, j) });
    d.render = {
      jobId: job.id,
      status: job.status,
      progress: 0,
      etaSec: -1,
      elapsedSec: 0,
      error: '',
      filePath,
      fileName,
      attempts: (d.render?.attempts ?? 0) + 1,
      startedAt: Date.now(),
    };
    d.stage = 'rendering';
    return this.saveDraft(d);
  }

  /** live progress from the render job (the dashboard polls / receives SSE) */
  progress(job: RenderJob | null): void {
    const d = this.store.readDraft();
    if (!d || !d.render || !job || job.id !== d.render.jobId || d.stage !== 'rendering') return;
    Object.assign(d.render, { status: job.status, progress: job.progress, etaSec: job.etaSec, elapsedSec: job.elapsedSec });
    this.store.writeDraft(d);
  }

  cancelRender(): Draft {
    const d = this.draftOrThrow();
    if (d.stage !== 'rendering' || !d.render) throw new SmartError('Nothing is rendering.');
    this.deps.cancelRender(d.render.jobId);
    return d;
  }

  /** after a failed render: back to the ending editor (text and result unchanged) */
  backToEnding(): Draft {
    const d = this.draftOrThrow();
    if (d.stage !== 'failed') throw new SmartError('Only after a failed or cancelled render.');
    d.stage = 'ending';
    d.endingApproved = false;
    return this.saveDraft(d);
  }

  retry(): Draft {
    const d = this.draftOrThrow();
    if (d.stage !== 'failed') throw new SmartError('Retry is for a failed or cancelled render.');
    d.stage = 'ending';
    this.store.writeDraft(d);
    return this.render();
  }

  /** called when the render job ends: validate → commit → retention, or mark failed (nothing is committed) */
  async onRenderEnd(draftId: string, job: RenderJob): Promise<void> {
    const d = this.store.readDraft();
    if (!d || d.id !== draftId || !d.render || d.render.jobId !== job.id) return;
    d.render.status = job.status;
    d.render.elapsedSec = job.elapsedSec;
    if (job.status !== 'done') {
      d.render.error = job.status === 'cancelled' ? 'Render cancelled.' : job.error || 'Render failed.';
      d.stage = 'failed';
      this.removePartial(d.render.filePath);
      this.releaseCliff(d.id);
      this.saveDraft(d);
      return;
    }
    let problem = '';
    try {
      problem = this.validateVideo(d);
    } catch (e) {
      problem = `Could not inspect the video: ${(e as Error).message}`;
    }
    if (problem) {
      d.render.error = problem;
      d.stage = 'failed';
      this.removePartial(d.render.filePath);
      this.releaseCliff(d.id);
      this.saveDraft(d);
      return;
    }
    d.render.progress = 1;
    const rec = this.commit(d);
    d.completedEpisodeId = rec.id;
    d.stage = 'completed';
    this.saveDraft(d);
    this.applyRetention(rec.id);
    this.notify();
  }

  /** the rendered file must exist, be H.264 + AAC, have the episode's size and length */
  validateVideo(d: Draft): string {
    return videoProblem(this.deps.probe, d.render!.filePath, d.race!.videoSeconds);
  }

  private removePartial(file: string): void {
    try {
      if (file && path.dirname(path.resolve(file)) === path.resolve(this.smartDir()) && fs.existsSync(file)) {
        const u = this.store.read();
        if (!u.episodes.some((e) => path.resolve(e.videoPath) === path.resolve(file))) fs.unlinkSync(file);
      }
    } catch {
      /* best effort */
    }
  }

  /** writes the episode into the history once (idempotent by draft id) */
  commit(d: Draft): EpisodeRecord {
    const size = fs.existsSync(d.render!.filePath) ? fs.statSync(d.render!.filePath).size : 0;
    return this.store.update((u) => {
      const existing = u.episodes.find((e) => e.draftId === d.id);
      if (existing) return existing;
      const number = u.episodes.some((e) => e.number === d.episode) ? this.nextNumber(u) : d.episode;
      // the state before this episode, so an episode reset can wind back to exactly here
      this.store.saveSnapshot(number, u);
      const script = d.script!;
      const ending = d.ending!;
      const id = `ep-${pad(number, 6)}-${d.id.slice(0, 6)}`;
      // the continued cliffhanger is consumed (once); any other open one is superseded
      let prevCliff = '';
      for (const c of u.cliffhangers) {
        if (c.id === script.cliffhangerId && (c.status === 'reserved' || c.status === 'pending')) {
          c.status = 'consumed';
          c.consumedEpisodeId = id;
          c.reservedBy = '';
          prevCliff = c.id;
        } else if (c.status === 'pending' || c.status === 'reserved') {
          c.status = 'cancelled';
          c.reservedBy = '';
        }
      }
      const cl = ending.cliffhanger;
      const cliff: Cliffhanger = {
        id: `cl-${pad(number, 6)}-${crypto.randomBytes(3).toString('hex')}`,
        sourceEpisodeId: id,
        text: cl.text,
        chars: cl.chars.length ? cl.chars : [cl.speaker],
        category: cl.category,
        key: cl.key,
        stats: cl.stats,
        createdAt: Date.now(),
        status: 'pending',
        reservedBy: '',
        consumedEpisodeId: '',
      };
      u.cliffhangers.push(cliff);
      if (u.cliffhangers.length > 200) u.cliffhangers = u.cliffhangers.slice(-200);
      const rec: EpisodeRecord = {
        id,
        number,
        createdAt: Date.now(),
        title: ending.title,
        script,
        category: script.category,
        participants: d.outcome!.participants,
        appearances: Object.fromEntries(CHAR_KEYS.map((k) => [k, ['classic', ...u.profiles[k].accessories].join(', ')])),
        seed: d.seed,
        outcome: d.outcome!,
        ending,
        cliffhangerId: cliff.id,
        previousCliffhangerId: prevCliff,
        videoFile: d.render!.fileName,
        videoPath: d.render!.filePath,
        videoSeconds: d.race!.videoSeconds,
        videoBytes: size,
        videoDeleted: false,
        hookType: d.race!.hook?.type ?? '',
        format: formatOf(d),
        renderStatus: 'done',
        draftId: d.id,
        drive: { status: '', jobId: '', fileId: '', link: '', error: '' },
      };
      u.episodes.push(rec);
      // dialogue usage (anti-repetition)
      const said = [...script.lines, ...(ending.breakRoom ?? []), ...ending.victory, ...ending.reaction];
      // a line of the opening told again in the break room counts once
      const used = new Set(said.map((l) => l.dialogueId).filter(Boolean));
      for (const id2 of used) {
        const cur = u.usage.lines[id2] ?? { count: 0, last: 0 };
        u.usage.lines[id2] = { count: cur.count + 1, last: number };
      }
      const pair = [script.focus, script.responder].filter(Boolean).sort().join('+');
      u.usage.episodes.push({
        episode: number,
        opening: script.lines[0] ? openingShape(script.lines[0].text, allNames(u.profiles)) : '',
        category: script.category,
        event: script.eventId,
        pair,
        cliff: cl.key,
        texts: [...new Set(said.map((l) => l.text))],
      });
      if (u.usage.episodes.length > 80) u.usage.episodes = u.usage.episodes.slice(-80);
      // a story event that gives a character a new accessory is recorded on the profile (looks are not redrawn)
      const src = script.lines[0]?.dialogueId ? entry(script.lines[0].dialogueId) : undefined;
      if (src?.grants?.accessory) {
        const p = u.profiles[script.focus];
        if (!p.accessories.includes(src.grants.accessory)) p.accessories.push(src.grants.accessory);
      }
      // the character memory: what the story used, and the accepted proposals (same atomic write, once per draft)
      applyEpisodeMemory(u.memory, d.proposals ?? null, script, number, id);
      if (script.eventId && !script.eventId.startsWith('birthday')) u.profiles[script.focus].personalEvents.push(`${number}:${script.eventId}`);
      return rec;
    });
  }

  /** keeps the newest N Smart videos: deletes only the oldest Smart video files (never history, never other files) */
  applyRetention(protectId: string): string[] {
    const removed: string[] = [];
    const dir = path.resolve(this.smartDir());
    this.store.update((u) => {
      const keep = Math.max(1, Math.round(u.settings.retention));
      const live = u.episodes.filter((e) => !e.videoDeleted).sort((a, b) => a.number - b.number);
      let excess = live.length - keep;
      for (const e of live) {
        if (excess <= 0) break;
        if (e.id === protectId) continue;
        const file = path.resolve(e.videoPath);
        const safe = path.dirname(file) === dir && SMART_FILE_RE.test(path.basename(file));
        if (!safe) continue;
        if (e.drive.status === 'uploading') continue;
        try {
          if (fs.existsSync(file)) fs.unlinkSync(file);
          e.videoDeleted = true;
          removed.push(e.videoFile);
          excess--;
        } catch (err) {
          console.warn('[smart] could not delete', file, err);
        }
      }
    });
    return removed;
  }

  // ---- episode reset -------------------------------------------------------------------------------------------------

  private resetTarget(u: Universe, keep: unknown): number {
    const k = Number(keep);
    if (!Number.isInteger(k) || k < 0) throw new SmartError('Choose how many episodes to keep (0 resets all).');
    const last = this.nextNumber(u) - 1;
    const d = this.store.readDraft();
    const open = !!d && d.stage !== 'completed';
    if (k > last) throw new SmartError(`There are only ${last} episodes.`);
    if (k === last && !open) throw new SmartError(k === 0 ? 'There is nothing to reset yet.' : `Nothing comes after episode ${k}.`);
    return k;
  }

  /** what a reset that keeps episodes 1…keep would remove (nothing is changed) */
  resetPreview(keep: unknown) {
    const u = this.store.read();
    const k = this.resetTarget(u, keep);
    const d = this.store.readDraft();
    const remove = u.episodes
      .filter((e) => e.number > k)
      .sort((a, b) => a.number - b.number)
      .map((e) => ({ number: e.number, title: e.title, videoFile: e.videoFile, videoKept: !e.videoDeleted, uploaded: e.drive.status === 'done', link: e.drive.link }));
    return {
      keep: k,
      remove,
      exact: k === 0 || snapshotFits(this.store.readSnapshot(k + 1), u, k),
      draftEpisode: d && d.stage !== 'completed' ? d.episode : null,
      rendering: d?.stage === 'rendering',
      nextEpisode: k + 1,
    };
  }

  /**
   * Keeps episodes 1…keep and removes the rest (keep = 0: all). The universe, the draft and the removed videos are
   * first copied or moved to data/smart/reset-backup-<time>/ — nothing is lost, and Drive copies are not touched.
   */
  resetEpisodes(keep: unknown, confirm: boolean) {
    if (confirm !== true) throw new SmartError('Confirm the reset first.');
    return this.store.locked(() => {
      const u = this.store.read();
      const k = this.resetTarget(u, keep);
      const d = this.store.readDraft();
      if (d?.stage === 'rendering') throw new SmartError('An episode is rendering. Cancel the render first.');
      const removed = u.episodes.filter((e) => e.number > k);
      if (!removed.length) {
        // nothing after episode k: only the unfinished episode goes
        this.discardDraft();
        return { keep: k, removed: 0, exact: true, notes: ['Only the unfinished episode was discarded.'], backup: '', movedVideos: [] as string[], nextEpisode: k + 1 };
      }
      if (removed.some((e) => e.drive.status === 'uploading')) throw new SmartError('A removed episode is uploading to Google Drive. Wait for it to finish.');
      const stamp = new Date(this.now()).toISOString().replace(/[:.]/g, '-');
      const backup = path.join(this.store.dir, `reset-backup-${stamp}`);
      fs.mkdirSync(backup, { recursive: true });
      for (const f of [this.store.universeFile, this.store.draftFile]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(backup, path.basename(f)));
      // the removed episodes' videos move into the backup (only Smart videos in the Smart folder)
      const dir = path.resolve(this.smartDir());
      const moved: string[] = [];
      for (const e of removed) {
        const file = path.resolve(e.videoPath);
        if (e.videoDeleted || path.dirname(file) !== dir || !SMART_FILE_RE.test(path.basename(file)) || !fs.existsSync(file)) continue;
        moveFile(file, path.join(backup, path.basename(file)));
        moved.push(path.basename(file));
      }
      // snapshots of episodes that no longer exist are stale (the one before episode keep + 1 still matches)
      for (const n of this.store.snapshotNumbers())
        if (n > k + 1) {
          fs.mkdirSync(path.join(backup, 'snapshots'), { recursive: true });
          moveFile(this.store.snapshotFile(n), path.join(backup, 'snapshots', path.basename(this.store.snapshotFile(n))));
        }
      const res = rollbackUniverse(u, k, k === 0 ? null : this.store.readSnapshot(k + 1));
      this.store.writeUniverse(u);
      this.store.writeDraft(null);
      this.notify();
      return { keep: k, removed: res.removedIds.length, exact: res.exact, notes: res.notes, backup, movedVideos: moved, nextEpisode: k + 1 };
    });
  }

  discardDraft(): void {
    const d = this.store.readDraft();
    if (!d) return;
    if (d.stage === 'rendering') throw new SmartError('The episode is rendering. Cancel the render first.');
    this.releaseCliff(d.id);
    this.store.writeDraft(null);
    this.notify();
  }

  // ---- cliffhanger reservations -----------------------------------------------------------------------------------

  private pendingCliff(u: Universe): Cliffhanger | null {
    return u.cliffhangers.filter((c) => c.status === 'pending').sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
  }

  private reserveCliff(id: string, draftId: string): void {
    this.store.update((u) => {
      const c = u.cliffhangers.find((x) => x.id === id);
      if (c && (c.status === 'pending' || (c.status === 'reserved' && c.reservedBy === draftId))) {
        c.status = 'reserved';
        c.reservedBy = draftId;
      }
    });
  }

  private releaseCliff(draftId: string): void {
    this.store.update((u) => {
      for (const c of u.cliffhangers)
        if (c.status === 'reserved' && c.reservedBy === draftId) {
          c.status = 'pending';
          c.reservedBy = '';
        }
    });
  }

  /** edits the pending cliffhanger's text (before the next episode uses it) */
  editPendingCliffhanger(id: string, text: string): Cliffhanger {
    return this.store.update((u) => {
      const c = u.cliffhangers.find((x) => x.id === id);
      if (!c || c.status !== 'pending') throw new SmartError('Only a pending cliffhanger can be edited.');
      const t = text.replace(/\s+/g, ' ').trim().slice(0, 110);
      if (!t) throw new SmartError('The cliffhanger needs text.');
      if (t !== c.text) {
        c.text = t;
        c.key = `custom:${normalize(t).slice(0, 40)}`;
      }
      return c;
    });
  }

  // ---- Drive ------------------------------------------------------------------------------------------------------

  upload(episodeId: string, force = false): EpisodeRecord {
    if (!this.deps.driveConnected()) throw new SmartError('Google Drive is not connected. Connect it in Settings first.', 401);
    const e = this.episode(episodeId);
    if (e.videoDeleted || !fs.existsSync(e.videoPath)) throw new SmartError('The local video was removed by the retention rule.');
    if (e.drive.status === 'uploading') {
      const j = this.deps.uploads.get(e.drive.jobId);
      if (j && j.status === 'uploading') return e;
    }
    if (e.drive.status === 'done' && !force) return e;
    const job = this.deps.uploads.start(e.videoPath, { force });
    return this.store.update((u) => {
      const r = u.episodes.find((x) => x.id === e.id)!;
      r.drive = {
        status: job.status === 'done' ? 'done' : job.status === 'error' ? 'error' : 'uploading',
        jobId: job.id,
        fileId: job.driveFileId,
        link: job.link,
        error: job.error,
      };
      return r;
    });
  }

  /** copies finished / failed upload results into the history */
  onUpload(job: UploadJob): void {
    const u = this.store.read();
    if (!u.episodes.some((e) => e.drive.jobId === job.id)) return;
    this.store.update((w) => {
      const e = w.episodes.find((x) => x.drive.jobId === job.id);
      if (!e) return;
      if (job.status === 'done') e.drive = { status: 'done', jobId: job.id, fileId: job.driveFileId, link: job.link, error: '' };
      else if (job.status === 'error' || job.status === 'cancelled') e.drive = { ...e.drive, status: 'error', error: job.error || 'Upload cancelled.' };
    });
    this.notify();
  }

  private syncUploads(u: Universe): void {
    for (const e of u.episodes) {
      if (e.drive.status !== 'uploading') continue;
      const j = this.deps.uploads.get(e.drive.jobId);
      if (!j) {
        // the app restarted during the upload: it can be retried
        e.drive = { ...e.drive, status: 'error', error: 'Upload interrupted. Retry.' };
      } else if (j.status !== 'uploading') this.onUpload(j);
    }
  }

  // ---- profiles and settings --------------------------------------------------------------------------------------

  updateProfile(id: CharKey, patch: Partial<CharacterProfile>): CharacterProfile {
    if (!CHAR_KEYS.includes(id)) throw new SmartError('Unknown character', 404);
    return this.store.update((u) => {
      const p = u.profiles[id];
      const str = (v: unknown, n = 120) => String(v ?? '').slice(0, n);
      const list = (v: unknown) =>
        Array.isArray(v)
          ? v
              .map((x) => str(x, 80))
              .filter(Boolean)
              .slice(0, 20)
          : undefined;
      const rel = (v: unknown) =>
        Array.isArray(v)
          ? v.slice(0, 12).map((r) => ({
              role: str((r as { role?: string }).role, 30).toLowerCase(),
              name: str((r as { name?: string }).name, 40),
              enabled: (r as { enabled?: boolean }).enabled !== false,
            }))
          : undefined;
      const next: CharacterProfile = {
        ...p,
        name: patch.name !== undefined ? str(patch.name, 24) || p.name : p.name,
        traits: list(patch.traits) ?? p.traits,
        speakingStyle: patch.speakingStyle !== undefined ? str(patch.speakingStyle, 300) : p.speakingStyle,
        expressions: list(patch.expressions) ?? p.expressions,
        strengths: list(patch.strengths) ?? p.strengths,
        weaknesses: list(patch.weaknesses) ?? p.weaknesses,
        interests: list(patch.interests) ?? p.interests,
        hobbies: list(patch.hobbies) ?? p.hobbies,
        birthday: patch.birthday !== undefined ? (/^\d{2}-\d{2}$/.test(String(patch.birthday)) ? String(patch.birthday) : '') : p.birthday,
        background: patch.background !== undefined ? str(patch.background, 300) : p.background,
        family: rel(patch.family) ?? p.family,
        friends: rel(patch.friends) ?? p.friends,
        pets: Array.isArray(patch.pets) ? patch.pets.slice(0, 6).map((x) => ({ kind: str(x.kind, 20), name: str(x.name, 30), enabled: x.enabled !== false })) : p.pets,
        favouriteFood: patch.favouriteFood !== undefined ? str(patch.favouriteFood, 60) : p.favouriteFood,
        goals: list(patch.goals) ?? p.goals,
        fears: list(patch.fears) ?? p.fears,
        habits: list(patch.habits) ?? p.habits,
        emotionalBehaviour: patch.emotionalBehaviour !== undefined ? str(patch.emotionalBehaviour, 300) : p.emotionalBehaviour,
        mood: patch.mood && EMOTIONS.includes(patch.mood) ? patch.mood : p.mood,
        relationships:
          patch.relationships && typeof patch.relationships === 'object'
            ? Object.fromEntries(
                Object.entries(patch.relationships)
                  .filter(([k]) => CHAR_KEYS.includes(k as CharKey))
                  .map(([k, v]) => [k, str(v, 80)]),
              )
            : p.relationships,
        rivals: Array.isArray(patch.rivals) ? patch.rivals.filter((r) => CHAR_KEYS.includes(r) && r !== id) : p.rivals,
        accessories: list(patch.accessories) ?? p.accessories,
        dialogueCategories: list(patch.dialogueCategories) ?? p.dialogueCategories,
      };
      u.profiles[id] = next;
      return next;
    });
  }

  resetProfile(id: CharKey): CharacterProfile {
    if (!CHAR_KEYS.includes(id)) throw new SmartError('Unknown character', 404);
    return this.store.update((u) => {
      const def = defaultProfiles()[id];
      // keep what the story has recorded (transformations, events)
      u.profiles[id] = { ...def, transformations: u.profiles[id].transformations, personalEvents: u.profiles[id].personalEvents };
      return u.profiles[id];
    });
  }

  updateSettings(patch: Partial<SmartSettings>): SmartSettings {
    return this.store.update((u) => {
      const s = u.settings;
      const num = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
      if (patch.retention !== undefined) s.retention = num(patch.retention, 1, 100, s.retention);
      if (patch.dialogueCooldown !== undefined) s.dialogueCooldown = num(patch.dialogueCooldown, 0, 100, s.dialogueCooldown);
      if (patch.eventCooldown !== undefined) s.eventCooldown = num(patch.eventCooldown, 0, 100, s.eventCooldown);
      if (patch.cliffCooldown !== undefined) s.cliffCooldown = num(patch.cliffCooldown, 0, 100, s.cliffCooldown);
      if (patch.aspect && ['9:16', '16:9', '1:1'].includes(patch.aspect)) s.aspect = patch.aspect;
      if (typeof patch.storyMode === 'boolean') s.storyMode = patch.storyMode;
      if (patch.format) s.format = mergeFormat(s.format, patch.format);
      if (patch.weights)
        for (const k of Object.keys(s.weights) as Array<keyof SmartSettings['weights']>)
          if (patch.weights[k] !== undefined) s.weights[k] = num(patch.weights[k], 0, 1000, s.weights[k]);
      if (Array.isArray(patch.scheduled))
        s.scheduled = patch.scheduled.slice(0, 50).map((x) => ({
          id: String(x.id || crypto.randomBytes(4).toString('hex')),
          ...(Number.isFinite(Number(x.episode)) && x.episode ? { episode: Math.round(Number(x.episode)) } : {}),
          ...(x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? { date: x.date } : {}),
          eventId: String(x.eventId ?? '').slice(0, 60),
        }));
      return s;
    });
  }
}

/** an episode without its bulky parts (for lists) */
function light(e: EpisodeRecord) {
  return {
    id: e.id,
    number: e.number,
    createdAt: e.createdAt,
    title: e.title,
    category: e.category,
    focus: e.script.focus,
    winners: e.outcome.winners,
    firstFinisher: e.outcome.firstFinisher,
    finishOrder: e.outcome.finishOrder,
    powerRanking: e.outcome.powerRanking,
    mvp: e.outcome.mvp,
    cliffhanger: e.ending.cliffhanger.text,
    videoFile: e.videoFile,
    videoSeconds: e.videoSeconds,
    videoBytes: e.videoBytes,
    videoDeleted: e.videoDeleted,
    drive: e.drive,
  };
}

/** rename, or copy + remove when the backup is on another drive */
function moveFile(from: string, to: string): void {
  try {
    fs.renameSync(from, to);
  } catch {
    fs.copyFileSync(from, to);
    fs.unlinkSync(from);
  }
}
