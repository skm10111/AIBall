/**
 * The conversation in the break room (the black hole in the middle of the race), written after the simulation, when
 * it is known who was in front and who was last when everybody was swallowed. Always short enough for the break.
 *
 *  - the bet was shown on the opening card: whoever is in front of the other rubs it in, and somebody who has nothing
 *    to do with it comments;
 *  - no story before the race, and the episode has a bet: this is where it is offered, with its penalty, so what is
 *    said on the track afterwards and the ending make sense;
 *  - otherwise everybody reacts to the race so far: whoever was robbed meets the thief, the leader boasts, the last
 *    one has an excuse;
 *  - now and then somebody's dog or cat turns up to cheer.
 */
import { sceneSeconds, timeScene } from '../../simulations/power-quest/scene';
import {
  CHAR_KEYS,
  type CharacterProfile,
  type CharKey,
  type DialogueUsage,
  type EpisodeFormat,
  type EpisodeScript,
  type RaceOutcome,
  type ScriptLine,
  type SmartSettings,
} from '../types';
import { BREAK_LINES_SECONDS, BREAK_OPENING, SHORT_BREAK } from './breakTiming';
import { pickLine, type PickContext } from './dialogue';
import { betOnCard } from './spec';
import { petName } from '../profiles';
import { addLineSounds } from './sfx';
import { makeLine } from './story';
import { activeThread } from './thread';
import { hashString, StoryRng } from './text';

export interface BreakInput {
  episode: number;
  script: EpisodeScript;
  outcome: RaceOutcome;
  format: EpisodeFormat;
  /** lines of the ending, which must not be said twice */
  ending: readonly ScriptLine[];
  profiles: Record<CharKey, CharacterProfile>;
  usage: DialogueUsage;
  settings: SmartSettings;
  seed: number;
}

/** seconds the lines need in the break room (more than BREAK_LINES_SECONDS: some would be left out) */
export function breakLinesSeconds(lines: readonly Pick<ScriptLine, 'speaker' | 'text'>[]): number {
  const timed = timeScene(
    lines.map((l) => ({ speaker: CHAR_KEYS.indexOf(l.speaker), text: l.text })),
    BREAK_OPENING,
    undefined,
    true,
  );
  // rounded up: a line that only just does not fit must not count as fitting
  return Math.ceil(sceneSeconds(timed, true) * 100 - 1e-6) / 100;
}

const fits = (lines: readonly ScriptLine[]) => breakLinesSeconds(lines) <= BREAK_LINES_SECONDS;

/** share of episodes in which a pet turns up */
const PET_SHARE = 0.4;

export function generateBreak(inp: BreakInput): ScriptLine[] {
  const { script, profiles: P, episode } = inp;
  const rng = new StoryRng((inp.seed ^ hashString(`break|${episode}`)) >>> 0);
  const told = inp.format.startStory;
  const known = [...script.lines, ...inp.ending];
  const ctx: PickContext = {
    episode,
    usage: inp.usage,
    settings: inp.settings,
    profiles: P,
    used: new Set(known.map((l) => l.dialogueId).filter(Boolean)),
    texts: known.map((l) => l.text),
  };
  const say = (who: CharKey, slot: string): ScriptLine | null => {
    const p = pickLine(slot, who, {}, ctx, rng);
    if (!p) return null;
    ctx.used.add(p.entry.id);
    ctx.texts.push(p.text);
    return makeLine(episode, 200, who, p.text, p.entry.emotion, p.entry.id);
  };
  /**
   * Adds a line that still fits, one that leaves the others their share of the time if there is any (three lines fill
   * the break; two long ones would stand there for ages).
   */
  const add = (lines: ScriptLine[], who: CharKey, slot: string, limit = BREAK_LINES_SECONDS): boolean => {
    const share = (limit * (lines.length + 1)) / 3 + (lines.length ? 0.1 : 0.4);
    let best: { l: ScriptLine; seconds: number } | null = null;
    for (let tries = 0; tries < 8; tries++) {
      const l = say(who, slot);
      if (!l) break;
      const seconds = breakLinesSeconds([...lines, l]);
      if (seconds <= limit && (!best || seconds < best.seconds)) best = { l, seconds };
      if (seconds <= share) break;
    }
    if (best) lines.push(best.l);
    return !!best;
  };
  const number = (lines: ScriptLine[]) =>
    lines.map((l, i) => ({ ...makeLine(episode, 201 + i, l.speaker, l.text, l.emotion, l.dialogueId), action: l.action, expression: l.expression, sound: l.sound }));
  const order = inp.outcome.breakRoom?.order ?? inp.outcome.participants;
  const lead = order[0];
  const last = order[order.length - 1];
  const owners = CHAR_KEYS.filter((k) => petName(P[k]) && P[k].pets.some((x) => x.enabled && /dog|cat/i.test(x.kind)));
  const withPet = owners.length > 0 && rng.next() < PET_SHARE;

  if (betOnCard(script, inp.format)) {
    const th = activeThread(script)!;
    const name = P[th.focus].name;
    const beat = order.indexOf(th.focus) < order.indexOf(th.other) ? 'ahead' : 'behind';
    const first = beat === 'ahead' ? th.focus : th.other;
    const taunt = makeLine(episode, 200, first, th.bet[beat][0].split('{focus}').join(name), 'smug', `thread.${th.bet.id}.${beat}.0`);
    const guest = rng.pick(CHAR_KEYS.filter((k) => k !== th.focus && k !== th.other));
    const lines = [taunt];
    add(lines, guest, 'v.break.bet', SHORT_BREAK.lines);
    return number([taunt, ...addLineSounds(lines.slice(1), P)]);
  }

  if (!told && activeThread(script)) {
    const story = script.lines.filter((l) => l.text.trim());
    const beat = (b: string) => story.filter((l) => l.dialogueId.startsWith('thread.') && l.dialogueId.endsWith(`.${b}`));
    const [ask, accept] = ['ask', 'accept'].map(beat);
    const th = activeThread(script)!;
    const name = P[th.focus].name;
    // nobody heard what the offer answers in the script: here it starts with the name of the one it is for
    const offer = beat('offer').map((l) => ({ ...l, text: `${name}! ${th.bet.offer.split('{focus}').join(name)}` }));
    const forfeit = beat('forfeit');
    // without the question in between, the penalty has to say when it is due
    const lose = forfeit.map((l) => ({ ...l, text: l.text.replace(/^Then /, 'Lose, and ') }));
    // the offer and the penalty are never left out; the first version that fits is told
    const versions = [
      [...offer, ...ask, ...forfeit, ...accept],
      [...offer, ...lose, ...accept],
      [...offer, ...ask, ...forfeit],
      [...offer, ...lose],
    ];
    const core = versions.find(fits) ?? versions[3];
    // time left: somebody else complains about the black hole first
    const hole: ScriptLine[] = [];
    add(hole, rng.pick(CHAR_KEYS.filter((k) => k !== th.other)), 'v.break.hole');
    return number(fits([...hole, ...core]) ? [...addLineSounds(hole, P), ...core] : core);
  }

  // about the race itself, always as an exchange: everybody answers the one before
  const theft = inp.outcome.breakRoom?.theft;
  const [x, y] = theft ? [theft.from, theft.by] : [lead, last];
  const hole = !theft && !told && rng.next() < 0.4;
  const write = (): ScriptLine[] => {
    const lines: ScriptLine[] = [];
    if (theft) {
      if (add(lines, x, 'v.break.robbed')) add(lines, y, 'v.break.thief');
    } else if (hole) {
      if (add(lines, x, 'v.break.hole')) add(lines, y, `v.roast.${x}`);
    } else {
      add(lines, x, 'v.break.lead');
      if (withPet) {
        const guests = owners.filter((k) => k !== x);
        const owner = rng.pick(guests.length ? guests : owners);
        if (add(lines, owner, 'v.pet.say')) add(lines, rng.pick(CHAR_KEYS.filter((k) => k !== owner)), 'v.pet.reply');
        return lines;
      }
      add(lines, y, 'v.break.last');
    }
    add(lines, x, `v.roast.${y}`);
    return lines;
  };
  return addLineSounds(number(write()), P);
}
