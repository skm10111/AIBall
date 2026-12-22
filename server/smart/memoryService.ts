/**
 * Character Universe management (button-driven): memories, promises, story arcs, relationships, running jokes,
 * hand-made story events, audience notes, the next episode's chosen memory, memory settings, export / import.
 *
 * Franchise data is protected: memories, promises and arcs are never deleted, only disabled / archived / cancelled;
 * events and audience notes are cancelled / dismissed. Import backs the current universe up first.
 */
import crypto from 'node:crypto';
import { pairKey } from '../../src/smart/memory/defaults';
import { activeMajor } from '../../src/smart/memory/arcs';
import { baseline } from '../../src/smart/memory/defaults';
import { CHAR_KEYS, EMOTIONS, type CharKey, type Emotion } from '../../src/smart/types';
import {
  ALL_MEMORY_CATEGORIES,
  ARC_STATUSES,
  AUDIENCE_KINDS,
  MEMORY_STATUSES,
  PROMISE_STATUSES,
  REL_DIMS,
  type AudienceNote,
  type CharacterMemory,
  type CharacterPromise,
  type EventKind,
  type JokeLine,
  type MemoryCategory,
  type MemorySettings,
  type MemoryState,
  type PromiseCondition,
  type RunningJoke,
  type StoryArc,
  type StoryEvent,
} from '../../src/smart/memory/types';
import { SmartError } from './service';
import type { SmartStore } from './store';

type Obj = Record<string, unknown>;
const str = (v: unknown, n: number, def = '') => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : def);
const char = (v: unknown, def?: CharKey): CharKey => {
  if (CHAR_KEYS.includes(v as CharKey)) return v as CharKey;
  if (def) return def;
  throw new SmartError('Choose a character.');
};
const chars = (v: unknown): CharKey[] => (Array.isArray(v) ? [...new Set(v.filter((x) => CHAR_KEYS.includes(x as CharKey)) as CharKey[])] : []);
const num = (v: unknown, lo: number, hi: number, def: number) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : def);
const emotion = (v: unknown, def: Emotion = 'neutral'): Emotion => (EMOTIONS.includes(v as Emotion) ? (v as Emotion) : def);
const id = (p: string) => `${p}-${crypto.randomBytes(5).toString('hex')}`;
const today = () => new Date().toISOString().slice(0, 10);

function condition(v: unknown): PromiseCondition {
  const c = (v ?? {}) as Obj;
  const kind = ['win', 'podium', 'beat', 'wins', 'manual'].includes(c.kind as string) ? (c.kind as PromiseCondition['kind']) : 'win';
  return {
    kind,
    ...(kind === 'beat' ? { target: char(c.target, 'rex') } : {}),
    ...(kind === 'wins' ? { count: num(c.count, 1, 10000, 5) } : {}),
  };
}

export class CharacterUniverseService {
  constructor(
    private store: SmartStore,
    private notify: () => void = () => {},
  ) {}

  private edit<R>(fn: (m: MemoryState, episodes: number) => R): R {
    const r = this.store.update((u) =>
      fn(
        u.memory,
        u.episodes.reduce((mx, e) => Math.max(mx, e.number), 0),
      ),
    );
    this.notify();
    return r;
  }

  state(): MemoryState {
    return this.store.read().memory;
  }

  // ---- memories ---------------------------------------------------------------------------------------------------

  addMemory(b: Obj): CharacterMemory {
    return this.edit((m, last) => {
      const title = str(b.title, 120);
      if (!title) throw new SmartError('The memory needs a title.');
      const k = char(b.character);
      const x: CharacterMemory = {
        id: id('mem'),
        sourceEpisodeId: '',
        sourceEpisode: num(b.sourceEpisode, 0, last, 0),
        character: k,
        related: chars(b.related).filter((r) => r !== k),
        people: Array.isArray(b.people)
          ? b.people
              .map((p) => str(p, 40))
              .filter(Boolean)
              .slice(0, 6)
          : [],
        category: ALL_MEMORY_CATEGORIES.includes(b.category as MemoryCategory) ? (b.category as MemoryCategory) : 'shared-experience',
        title,
        phrase: str(b.phrase, 80) || title.replace(/^./, (c) => c.toLowerCase()),
        description: str(b.description, 500),
        dialogue: str(b.dialogue, 200),
        emotion: emotion(b.emotion),
        importance: num(b.importance, 0, 100, 50),
        createdAt: Date.now(),
        storyDate: str(b.storyDate, 10) || today(),
        lastReferenced: 0,
        references: 0,
        cooldown: num(b.cooldown, 0, 500, 0),
        status: MEMORY_STATUSES.includes(b.status as never) ? (b.status as CharacterMemory['status']) : 'active',
        arcId: '',
        promiseId: '',
        autoReference: b.autoReference !== false,
        permanent: b.permanent === true,
        needsResolution: b.needsResolution === true,
        origin: b.origin === 'audience' ? 'audience' : 'manual',
      };
      m.memories.push(x);
      return x;
    });
  }

  updateMemory(mid: string, b: Obj): CharacterMemory {
    return this.edit((m) => {
      const x = m.memories.find((v) => v.id === mid);
      if (!x) throw new SmartError('Memory not found', 404);
      if (b.title !== undefined) x.title = str(b.title, 120) || x.title;
      if (b.phrase !== undefined) x.phrase = str(b.phrase, 80) || x.phrase;
      if (b.description !== undefined) x.description = str(b.description, 500);
      if (b.dialogue !== undefined) x.dialogue = str(b.dialogue, 200);
      if (b.category !== undefined && ALL_MEMORY_CATEGORIES.includes(b.category as MemoryCategory)) x.category = b.category as MemoryCategory;
      if (b.related !== undefined) x.related = chars(b.related).filter((r) => r !== x.character);
      if (b.importance !== undefined) x.importance = num(b.importance, 0, 100, x.importance);
      if (b.cooldown !== undefined) x.cooldown = num(b.cooldown, 0, 500, x.cooldown);
      if (b.emotion !== undefined) x.emotion = emotion(b.emotion, x.emotion);
      if (b.status !== undefined && MEMORY_STATUSES.includes(b.status as never)) x.status = b.status as CharacterMemory['status'];
      if (typeof b.autoReference === 'boolean') x.autoReference = b.autoReference;
      if (typeof b.permanent === 'boolean') x.permanent = b.permanent;
      if (typeof b.needsResolution === 'boolean') x.needsResolution = b.needsResolution;
      // "mark important": high importance and never archived automatically
      if (b.important === true) {
        x.importance = Math.max(x.importance, 90);
        x.permanent = true;
      }
      return x;
    });
  }

  // ---- promises ---------------------------------------------------------------------------------------------------

  addPromise(b: Obj): CharacterPromise {
    return this.edit((m, last) => {
      const recipient = str(b.recipient, 40);
      const what = str(b.what, 60) || 'a trophy';
      if (!recipient) throw new SmartError('Who is the promise to?');
      const k = char(b.character);
      const p: CharacterPromise = {
        id: id('prm'),
        character: k,
        recipient,
        what,
        description: str(b.description, 300) || `${what} for ${recipient}`,
        sourceEpisode: last,
        sourceEpisodeId: '',
        condition: condition(b.condition),
        status: 'pending',
        lastReferenced: 0,
        fulfilledEpisode: 0,
        memoryIds: [],
        importance: num(b.importance, 0, 100, 70),
        expiresEpisode: num(b.expiresEpisode, 0, 100000, 0),
        createdAt: Date.now(),
        progress: [],
      };
      m.promises.push(p);
      return p;
    });
  }

  updatePromise(pid: string, b: Obj): CharacterPromise {
    return this.edit((m, last) => {
      const p = m.promises.find((v) => v.id === pid);
      if (!p) throw new SmartError('Promise not found', 404);
      if (b.recipient !== undefined) p.recipient = str(b.recipient, 40) || p.recipient;
      if (b.what !== undefined) p.what = str(b.what, 60) || p.what;
      if (b.description !== undefined) p.description = str(b.description, 300);
      if (b.condition !== undefined) p.condition = condition(b.condition);
      if (b.importance !== undefined) p.importance = num(b.importance, 0, 100, p.importance);
      if (b.expiresEpisode !== undefined) p.expiresEpisode = num(b.expiresEpisode, 0, 100000, p.expiresEpisode);
      if (b.status !== undefined && PROMISE_STATUSES.includes(b.status as never) && b.status !== p.status) {
        p.status = b.status as CharacterPromise['status'];
        if (p.status === 'fulfilled') p.fulfilledEpisode = last;
        p.progress.push({ episode: last, note: `Marked ${p.status} by hand.` });
      }
      return p;
    });
  }

  // ---- story arcs -------------------------------------------------------------------------------------------------

  addArc(b: Obj): StoryArc {
    return this.edit((m, last) => {
      const title = str(b.title, 100);
      if (!title) throw new SmartError('The arc needs a title.');
      const k = char(b.character);
      const a: StoryArc = {
        id: id('arc'),
        type: 'custom',
        title,
        character: k,
        supporting: chars(b.supporting).filter((x) => x !== k),
        startEpisode: last + 1,
        stage: 0,
        stages: ['it begins', 'it develops', 'it ends'],
        objective: str(b.objective, 200) || title,
        memoryIds: [],
        promiseId: '',
        stats: {},
        developments: [],
        completion: str(b.completion, 200) || 'Resolved by hand.',
        lastReferenced: last,
        status: activeMajor(m) < m.settings.maxActiveArcs ? 'active' : 'planned',
        resolvedEpisode: 0,
        outcome: '',
        major: true,
        createdAt: Date.now(),
        log: [{ episode: last + 1, note: 'Created by hand.' }],
      };
      m.arcs.push(a);
      return a;
    });
  }

  /** pause, resume, resolve or cancel an arc (resume respects the active-arc limit) */
  setArcStatus(aid: string, status: string, note = ''): StoryArc {
    return this.edit((m, last) => {
      const a = m.arcs.find((v) => v.id === aid);
      if (!a) throw new SmartError('Story arc not found', 404);
      if (!ARC_STATUSES.includes(status as never)) throw new SmartError('Unknown status');
      if (status === 'active' && a.status !== 'active' && a.major && activeMajor(m) >= m.settings.maxActiveArcs)
        throw new SmartError(`Already ${m.settings.maxActiveArcs} active story arcs. Pause or resolve one first (or raise the limit).`);
      a.status = status as StoryArc['status'];
      if (status === 'resolved') {
        a.resolvedEpisode = last;
        a.outcome = str(note, 200) || 'Resolved by hand.';
        a.stage = a.stages.length - 1;
      }
      a.log.push({ episode: last, note: str(note, 200) || `Marked ${status} by hand.` });
      return a;
    });
  }

  // ---- relationships ----------------------------------------------------------------------------------------------

  updateRelationship(pair: string, b: Obj) {
    return this.edit((m) => {
      const [x, y] = pair.split('+');
      const key = pairKey(char(x), char(y));
      const r = m.relationships[key];
      if (!r) throw new SmartError('Relationship not found', 404);
      if (Array.isArray(b.disagreements))
        r.disagreements = b.disagreements
          .map((d) => str(d, 120))
          .filter(Boolean)
          .slice(0, 5);
      if (b.reset === true) r.scores = baseline(key);
      if (b.scores && typeof b.scores === 'object') for (const d of REL_DIMS) if ((b.scores as Obj)[d] !== undefined) r.scores[d] = num((b.scores as Obj)[d], 5, 95, r.scores[d]);
      return r;
    });
  }

  // ---- running jokes ----------------------------------------------------------------------------------------------

  private variations(v: unknown): JokeLine[][] | undefined {
    if (!Array.isArray(v)) return undefined;
    const out = v
      .map((x) =>
        (Array.isArray(x) ? x : [])
          .map((l: Obj) => ({ by: l.by === 'other' ? ('other' as const) : ('owner' as const), text: str(l.text, 120) }))
          .filter((l) => l.text)
          .slice(0, 4),
      )
      .filter((x) => x.length)
      .slice(0, 12);
    return out.length ? out : undefined;
  }

  addJoke(b: Obj): RunningJoke {
    return this.edit((m) => {
      const title = str(b.title, 80);
      const vars = this.variations(b.variations);
      if (!title || !vars) throw new SmartError('A running joke needs a title and at least one variation.');
      const owner = char(b.owner);
      const j: RunningJoke = {
        id: id('joke'),
        owner,
        chars: [owner],
        title,
        category: 'friendly',
        originalEpisode: 0,
        originalDialogue: '',
        context: str(b.context, 300),
        variations: vars,
        hook: str(b.hook, 70) || `Can ${owner} win anyway?`,
        cliff: str(b.cliff, 80),
        lastUsed: 0,
        uses: 0,
        variationUse: {},
        cooldown: num(b.cooldown, 1, 200, 12),
        active: true,
      };
      m.jokes.push(j);
      return j;
    });
  }

  updateJoke(jid: string, b: Obj): RunningJoke {
    return this.edit((m) => {
      const j = m.jokes.find((v) => v.id === jid);
      if (!j) throw new SmartError('Running joke not found', 404);
      if (b.title !== undefined) j.title = str(b.title, 80) || j.title;
      if (b.context !== undefined) j.context = str(b.context, 300);
      if (b.hook !== undefined) j.hook = str(b.hook, 70);
      if (b.cliff !== undefined) j.cliff = str(b.cliff, 80);
      if (b.cooldown !== undefined) j.cooldown = num(b.cooldown, 1, 200, j.cooldown);
      if (typeof b.active === 'boolean') j.active = b.active;
      const v = this.variations(b.variations);
      if (v) j.variations = v;
      return j;
    });
  }

  // ---- hand-made story events -------------------------------------------------------------------------------------

  addEvent(b: Obj): StoryEvent {
    return this.edit((m) => {
      const line = str(b.line, 90);
      if (!line) throw new SmartError('Write the line the character says.');
      const k = char(b.character);
      const kinds = (Array.isArray(b.kinds) ? b.kinds : ['one-time']).filter((x): x is EventKind => ['one-time', 'memory', 'promise', 'arc', 'joke'].includes(x as string));
      const pr = (b.promise ?? null) as Obj | null;
      if (kinds.includes('promise') && !str(pr?.recipient, 40)) throw new SmartError('A promise needs a recipient.');
      const sch = (b.scheduled ?? {}) as Obj;
      const e: StoryEvent = {
        id: id('evt'),
        character: k,
        line,
        emotion: emotion(b.emotion, 'determined'),
        responder: CHAR_KEYS.includes(b.responder as CharKey) && b.responder !== k ? (b.responder as CharKey) : '',
        hook: str(b.hook, 70),
        stakes: str(b.stakes, 60),
        kinds: kinds.length ? kinds : ['one-time'],
        memoryCategory: ALL_MEMORY_CATEGORIES.includes(b.memoryCategory as MemoryCategory) ? (b.memoryCategory as MemoryCategory) : 'personal-appointment',
        promise: kinds.includes('promise') ? { recipient: str(pr?.recipient, 40), what: str(pr?.what, 60) || 'a trophy', condition: condition(pr?.condition) } : null,
        scheduled: {
          ...(Number.isFinite(Number(sch.episode)) && Number(sch.episode) > 0 ? { episode: Math.round(Number(sch.episode)) } : {}),
          ...(typeof sch.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sch.date) ? { date: sch.date } : {}),
        },
        status: 'queued',
        usedEpisode: 0,
        createdAt: Date.now(),
      };
      m.events.push(e);
      return e;
    });
  }

  cancelEvent(eid: string): StoryEvent {
    return this.edit((m) => {
      const e = m.events.find((v) => v.id === eid);
      if (!e) throw new SmartError('Event not found', 404);
      if (e.status === 'queued') e.status = 'cancelled';
      if (m.next.eventId === eid) m.next.eventId = '';
      return e;
    });
  }

  // ---- audience ---------------------------------------------------------------------------------------------------

  addAudience(b: Obj): AudienceNote {
    return this.edit((m) => {
      const text = str(b.text, 300);
      if (!text) throw new SmartError('Write the audience note.');
      const a: AudienceNote = {
        id: id('aud'),
        kind: AUDIENCE_KINDS.includes(b.kind as never) ? (b.kind as AudienceNote['kind']) : 'comment',
        text,
        chars: chars(b.chars),
        createdAt: Date.now(),
        status: 'open',
        usedIn: [],
      };
      m.audience.push(a);
      return a;
    });
  }

  setAudienceStatus(aid: string, status: string): AudienceNote {
    return this.edit((m) => {
      const a = m.audience.find((v) => v.id === aid);
      if (!a) throw new SmartError('Note not found', 404);
      a.status = status === 'open' ? 'open' : 'dismissed';
      return a;
    });
  }

  // ---- next episode, settings -------------------------------------------------------------------------------------

  /** chooses one memory / promise / arc / joke / event for the next generated script ('' clears) */
  setNext(b: Obj): MemoryState['next'] {
    return this.edit((m) => {
      const next = { memoryId: '', eventId: '', jokeId: '', arcId: '', promiseId: '' };
      const kind = str(b.kind, 10);
      const ref = str(b.id, 60);
      if (ref) {
        const ok =
          (kind === 'memory' && m.memories.some((x) => x.id === ref && x.status !== 'disabled')) ||
          (kind === 'event' && m.events.some((x) => x.id === ref && x.status === 'queued')) ||
          (kind === 'joke' && m.jokes.some((x) => x.id === ref && x.active)) ||
          (kind === 'arc' && m.arcs.some((x) => x.id === ref && (x.status === 'active' || x.status === 'planned'))) ||
          (kind === 'promise' && m.promises.some((x) => x.id === ref && (x.status === 'pending' || x.status === 'in-progress')));
        if (!ok) throw new SmartError('That item cannot be used for the next episode (disabled, finished or not found).');
        (next as Record<string, string>)[`${kind}Id`] = ref;
      }
      m.next = next;
      return next;
    });
  }

  updateSettings(b: Obj): MemorySettings {
    return this.edit((m) => {
      const s = m.settings;
      if (b.maxActiveArcs !== undefined) s.maxActiveArcs = num(b.maxActiveArcs, 1, 10, s.maxActiveArcs);
      if (b.promiseCooldown !== undefined) s.promiseCooldown = num(b.promiseCooldown, 1, 50, s.promiseCooldown);
      if (b.arcCooldown !== undefined) s.arcCooldown = num(b.arcCooldown, 1, 50, s.arcCooldown);
      if (b.relationshipCooldown !== undefined) s.relationshipCooldown = num(b.relationshipCooldown, 1, 50, s.relationshipCooldown);
      if (typeof b.autoPropose === 'boolean') s.autoPropose = b.autoPropose;
      if (b.cooldowns && typeof b.cooldowns === 'object')
        for (const k of Object.keys(s.cooldowns) as Array<keyof MemorySettings['cooldowns']>)
          if ((b.cooldowns as Obj)[k] !== undefined) s.cooldowns[k] = num((b.cooldowns as Obj)[k], 1, 500, s.cooldowns[k]);
      return s;
    });
  }

  // ---- export / import --------------------------------------------------------------------------------------------

  exportData() {
    return this.store.exportData();
  }

  importData(data: unknown, confirm: boolean, draftOpen: boolean): { backup: string } {
    if (!confirm) throw new SmartError('Importing replaces the whole character universe and race history. Confirm to continue.');
    if (draftOpen) throw new SmartError('Finish or discard the episode in progress before importing.');
    try {
      const backup = this.store.importData(data);
      this.notify();
      return { backup };
    } catch (e) {
      throw new SmartError((e as Error).message);
    }
  }
}
