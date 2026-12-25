/**
 * Power Quest Arena: picking what the characters say about a race event, and playing it one line at a time.
 *
 * - `bookConversation` turns a book event (book, who read it, who it hit, whether it worked or a shield stopped it)
 *   into a conversation from dialogue-data.ts: an exact attacker → victim conversation first, then the reader's
 *   own conversation, then a generic reader line plus the right reaction (victim or shield holder).
 * - `DialogueManager` shows one conversation at a time, line after line. A conversation with a higher priority
 *   interrupts a lower one; others wait in a short queue and are dropped once outdated. It never touches the race:
 *   it only decides which line is on screen when.
 */
import type { BookId } from './books';
import type { CharKey, Mood } from './characters';
import { ACTOR_LINES, AREA, BLOCK_LINES, CHATTER, CHATTER_PRIORITY, CONVERSATIONS, PRIORITY, TARGETED, VICTIM_LINES, type ChatterKind, type Conversation } from './dialogue-data';

export interface DialogueConfig {
  /** pause between two lines of one conversation (s) */
  lineGap: number;
  /** shortest and longest time a line stays up (s) */
  minLine: number;
  maxLine: number;
  /** seconds a book conversation may wait in the queue before it is outdated */
  bookMaxDelay: number;
  /** how many recent conversation ids count as "recently used" */
  historySize: number;
  /** most conversations waiting at once */
  queueSize: number;
}

export const DIALOGUE_CONFIG: DialogueConfig = { lineGap: 0.15, minLine: 2, maxLine: 3.6, bookMaxDelay: 1.5, historySize: 8, queueSize: 2 };

export interface PlannedLine {
  who: CharKey;
  text: string;
  mood: Mood;
  dur: number;
}

export interface PlannedConversation {
  id: string;
  priority: number;
  lines: PlannedLine[];
}

export type BookOutcome = 'done' | 'blocked' | 'nothing' | 'boost';

export interface BookEvent {
  book: BookId;
  actor: CharKey;
  /** the rival the book acted on (theft, doom, swap) */
  target?: CharKey;
  outcome: BookOutcome;
  /** characters whose Valhalla shield stopped this book */
  blockedBy?: CharKey[];
}

/** seconds a line stays up: about 2–3 s, longer lines a little longer */
export function lineSeconds(text: string, cfg: DialogueConfig = DIALOGUE_CONFIG): number {
  return Math.max(cfg.minLine, Math.min(cfg.maxLine, 1.55 + text.length * 0.045));
}

const HOSTILE: ReadonlySet<BookId> = new Set<BookId>(['theft', 'doom', 'swap', 'time', 'chaos']);

function moodFor(text: string, role: 'actor' | 'victim' | 'blocker' | 'other', book?: BookId): Mood {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length > 6 && letters === letters.toUpperCase()) return 'shock';
  if (text.includes('?!')) return role === 'victim' ? 'angry' : 'shock';
  if (role === 'victim') return 'angry';
  if (role === 'blocker') return 'smug';
  if (role === 'actor') return book && HOSTILE.has(book) ? 'smug' : 'happy';
  return 'normal';
}

function plan(
  id: string,
  priority: number,
  lines: Array<{ who: CharKey; text: string; dur?: number; role: 'actor' | 'victim' | 'blocker' | 'other' }>,
  book?: BookId,
): PlannedConversation {
  return {
    id,
    priority,
    lines: lines.map((l) => ({ who: l.who, text: l.text, mood: moodFor(l.text, l.role, book), dur: l.dur ?? lineSeconds(l.text) })),
  };
}

function fromConversation(c: Conversation, priority: number, victim?: CharKey, blocker?: CharKey): PlannedConversation {
  return plan(
    c.id,
    priority,
    c.lines.map((l) => ({ who: l.who, text: l.text, dur: l.dur, role: l.who === c.actor ? 'actor' : l.who === victim ? 'victim' : l.who === blocker ? 'blocker' : 'other' })),
    c.book,
  );
}

/** one line from a list (a seeded pick when there are variations) */
function choose(list: readonly string[], pick: (n: number) => number): string {
  return list[list.length > 1 ? pick(list.length) : 0];
}

/**
 * The conversation for a book event, or null when nothing should be said (the book did nothing, or everything
 * fitting was said recently). `present` is who takes part in this race: nobody else ever speaks. `recent` tells
 * whether a conversation id was used lately.
 */
export function bookConversation(ev: BookEvent, present: ReadonlySet<CharKey>, recent: (id: string) => boolean, pick: (n: number) => number): PlannedConversation | null {
  const { book, actor, target } = ev;
  if (ev.outcome === 'nothing' || !present.has(actor)) return null;
  const speakersHere = (c: Conversation) => c.lines.every((l) => present.has(l.who));
  const fresh = (p: PlannedConversation | null) => (p && !recent(p.id) ? p : null);
  const blockers = (ev.blockedBy ?? []).filter((k) => present.has(k) && k !== actor);
  const actorLine = () => choose(ACTOR_LINES[book][actor], pick);

  if (ev.outcome === 'blocked') {
    // a shield stopped the attack: the shield holder reacts, the intended victim never does
    const blocker = target && blockers.includes(target) ? target : blockers[0];
    if (!blocker) return null;
    const exact = CONVERSATIONS.find((c) => c.trigger === 'book-blocked' && c.actor === actor && c.target === blocker && (!c.book || c.book === book) && speakersHere(c));
    const special = exact ? fresh(fromConversation(exact, PRIORITY.attack, undefined, blocker)) : null;
    if (special) return special;
    return fresh(
      plan(
        `${book}-${actor}-blocked-by-${blocker}`,
        PRIORITY.attack,
        [
          { who: actor, text: actorLine(), role: 'actor' },
          { who: blocker, text: choose(BLOCK_LINES[blocker], pick), role: 'blocker' },
        ],
        book,
      ),
    );
  }

  if (ev.outcome === 'boost') {
    const boost = CONVERSATIONS.find((c) => c.trigger === 'book-swap-boost' && c.actor === actor);
    if (!boost) return null;
    if (speakersHere(boost)) return fresh(fromConversation(boost, PRIORITY.activation));
    // the supporting speaker isn't racing: the reader's own first line only
    const first = boost.lines[0];
    return fresh(plan(`${boost.id}-solo`, PRIORITY.activation, [{ who: first.who, text: first.text, role: 'actor' }], book));
  }

  if (TARGETED.has(book)) {
    // never guess the victim: without a target there is nothing to react to
    if (!target || !present.has(target) || target === actor) return null;
    const exact = CONVERSATIONS.find((c) => c.trigger === 'book' && c.book === book && c.actor === actor && c.target === target);
    const exactPlan = exact ? fresh(fromConversation(exact, PRIORITY.attack, target)) : null;
    if (exactPlan) return exactPlan;
    const victimLines = VICTIM_LINES[book as 'theft' | 'doom' | 'swap'][target];
    return fresh(
      plan(
        `${book}-${actor}-${target}-generic`,
        PRIORITY.attack,
        [
          { who: actor, text: actorLine(), role: 'actor' },
          { who: target, text: choose(victimLines, pick), role: 'victim' },
        ],
        book,
      ),
    );
  }

  // books without a single victim: the reader's conversation, if everyone in it is racing (and, for books that hit
  // everyone, nobody in it was shielded: a shielded ball must not complain about an effect it never got)
  const conv = CONVERSATIONS.find(
    (c) => c.trigger === 'book' && c.book === book && c.actor === actor && speakersHere(c) && !(AREA.has(book) && c.lines.some((l) => blockers.includes(l.who))),
  );
  const convPlan = conv ? fresh(fromConversation(conv, AREA.has(book) ? PRIORITY.attack : PRIORITY.activation)) : null;
  if (convPlan) return convPlan;
  const solo: Array<{ who: CharKey; text: string; role: 'actor' | 'blocker' }> = [{ who: actor, text: actorLine(), role: 'actor' }];
  if (AREA.has(book) && blockers.length) solo.push({ who: blockers[0], text: choose(BLOCK_LINES[blockers[0]], pick), role: 'blocker' });
  return fresh(plan(`${book}-${actor}-solo${solo.length > 1 ? `-${blockers[0]}` : ''}`, AREA.has(book) ? PRIORITY.attack : PRIORITY.activation, solo, book));
}

const CHATTER_MOOD: Record<ChatterKind, Mood> = {
  go: 'smug',
  legendary: 'happy',
  mythical: 'shock',
  curse: 'angry',
  freefall: 'shock',
  'theme-own': 'happy',
  'theme-other': 'shock',
  behind: 'shock',
  ahead: 'smug',
  close: 'angry',
  first: 'happy',
};

/** one line about a race situation, or null if the character has nothing for it */
export function chatterConversation(who: CharKey, kind: ChatterKind, pick: (n: number) => number): PlannedConversation | null {
  const list = CHATTER[who][kind];
  if (!list?.length) return null;
  const text = choose(list, pick);
  return { id: `chatter-${kind}-${who}`, priority: CHATTER_PRIORITY[kind], lines: [{ who, text, mood: CHATTER_MOOD[kind], dur: lineSeconds(text) }] };
}

/** a line as scheduled on the race clock */
export interface ShownLine extends PlannedLine {
  conv: string;
  priority: number;
  start: number;
  end: number;
}

/**
 * Plays conversations one at a time on the race clock. All decisions are made at submit/update time, so a
 * recording (and every re-render with the same seed) shows exactly the same lines.
 */
export class DialogueManager {
  /** every line shown so far, in order; `end` is cut short when a line is interrupted */
  readonly lines: ShownLine[] = [];
  private queue: Array<{ conv: PlannedConversation; deadline: number }> = [];
  private history: string[] = [];
  private activePriority = -1;
  private activeEnd = -Infinity;
  private closed = false;
  /** while set no conversation starts (the one on screen is finished): something else is about to take over */
  hold = false;
  /** nobody ever talks (the pure race) */
  muted = false;

  constructor(readonly cfg: DialogueConfig = DIALOGUE_CONFIG) {}

  /** whether a conversation id was used recently (no repeats) */
  recent = (id: string): boolean => this.history.includes(id);

  /** a conversation is on screen (or about to continue) at time t */
  busy(t: number): boolean {
    return t < this.activeEnd;
  }

  /**
   * Offer a conversation at time t. It starts now if nothing is playing or it outranks what is; otherwise it waits
   * up to `maxDelay` seconds (0: say it now or never). Returns whether it was started or queued.
   */
  submit(conv: PlannedConversation | null, t: number, maxDelay = 0): boolean {
    if (!conv || !conv.lines.length || this.closed || this.hold || this.muted) return false;
    if (this.recent(conv.id)) return false;
    if (!this.busy(t)) {
      this.start(conv, t);
      return true;
    }
    if (conv.priority > this.activePriority) {
      this.interrupt(t);
      this.start(conv, t);
      return true;
    }
    if (maxDelay <= 0) return false;
    // keep only the most important few: a lower one is dropped first
    this.queue.push({ conv, deadline: t + maxDelay });
    this.queue.sort((a, b) => b.conv.priority - a.conv.priority);
    if (this.queue.length > this.cfg.queueSize) this.queue.length = this.cfg.queueSize;
    return true;
  }

  /** advance to time t: start the next queued conversation once the current one is over, dropping outdated ones */
  update(t: number): void {
    if (this.busy(t) || this.hold) return;
    this.queue = this.queue.filter((q) => q.deadline >= t && !this.recent(q.conv.id));
    const next = this.queue.shift();
    if (next) this.start(next.conv, t);
  }

  /** the line on screen at time t */
  current(t: number): ShownLine | null {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      if (l.start <= t && t < l.end) return l;
      if (l.end <= t && l.start < t) break;
    }
    return null;
  }

  /**
   * Stop everything at time t (race over, or a new race): the queue is cleared and the current conversation is cut,
   * unless it is finish-line dialogue (priority ≥ keepFrom), which plays out. Nothing is accepted afterwards except
   * conversations with priority ≥ keepFrom.
   */
  close(t: number, keepFrom: number = PRIORITY.finish): void {
    this.queue = [];
    if (this.activePriority < keepFrom) this.interrupt(t);
    this.closed = true;
    this.keepFrom = keepFrom;
  }

  /** finish-line dialogue is still accepted after close() */
  submitFinal(conv: PlannedConversation | null, t: number): boolean {
    if (!conv || conv.priority < this.keepFrom) return false;
    const was = this.closed;
    this.closed = false;
    const ok = this.submit(conv, t, 0);
    this.closed = was;
    return ok;
  }

  private keepFrom = Infinity;

  private start(conv: PlannedConversation, t: number): void {
    let at = t;
    for (const l of conv.lines) {
      this.lines.push({ ...l, conv: conv.id, priority: conv.priority, start: at, end: at + l.dur });
      at += l.dur + this.cfg.lineGap;
    }
    this.activePriority = conv.priority;
    this.activeEnd = at - this.cfg.lineGap;
    this.history.push(conv.id);
    if (this.history.length > this.cfg.historySize) this.history.shift();
  }

  /** cut the playing conversation at t: the current line ends now, lines not yet started are removed */
  private interrupt(t: number): void {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      if (l.end <= t) break;
      if (l.start >= t) this.lines.splice(i, 1);
      else l.end = t;
    }
    this.activeEnd = Math.min(this.activeEnd, t);
    this.activePriority = -1;
  }
}
