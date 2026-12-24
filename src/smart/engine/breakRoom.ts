/**
 * The conversation in the break room (the black hole in the middle of the race), written after the simulation, when
 * it is known who was in front and who was last when everybody was swallowed. Always short enough for the ten seconds.
 *
 *  - no story before the race: this is where it is told. The bet keeps its offer and its penalty, an argument its
 *    first lines, so what is said on the track afterwards and the ending still make sense;
 *  - story before the race: everybody reacts to the race so far (the leader boasts, the last one has an excuse);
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
import { BREAK_LINES_SECONDS, BREAK_OPENING } from './breakTiming';
import { pickLine, type PickContext } from './dialogue';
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
  return Math.round(sceneSeconds(timed, true) * 100) / 100;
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
  /** adds a line that still fits: when one is too long, shorter ones of the same kind are tried (no slow last seconds) */
  const add = (lines: ScriptLine[], who: CharKey, slot: string): boolean => {
    for (let tries = 0; tries < 8; tries++) {
      const l = say(who, slot);
      if (!l) return false;
      if (fits([...lines, l])) {
        lines.push(l);
        return true;
      }
    }
    return false;
  };
  const number = (lines: ScriptLine[]) =>
    lines.map((l, i) => ({ ...makeLine(episode, 201 + i, l.speaker, l.text, l.emotion, l.dialogueId), action: l.action, expression: l.expression, sound: l.sound }));
  const order = inp.outcome.breakRoom?.order ?? inp.outcome.participants;
  const lead = order[0];
  const last = order[order.length - 1];
  const owners = CHAR_KEYS.filter((k) => petName(P[k]) && P[k].pets.some((x) => x.enabled && /dog|cat/i.test(x.kind)));
  const withPet = owners.length > 0 && rng.next() < PET_SHARE;

  if (!told) {
    const story = script.lines.filter((l) => l.text.trim());
    // what the story cannot lose comes first in this list; the first version that fits is told
    const versions: ScriptLine[][] = [];
    if (activeThread(script)) {
      const beat = (b: string) => story.filter((l) => l.dialogueId.startsWith('thread.') && l.dialogueId.endsWith(`.${b}`));
      const [offer, ask, forfeit, accept] = ['offer', 'ask', 'forfeit', 'accept'].map(beat);
      versions.push([...offer, ...ask, ...forfeit, ...accept], [...offer, ...ask, ...forfeit], [...offer, ...forfeit]);
    } else for (let n = Math.min(4, story.length); n >= 1; n--) versions.push(story.slice(0, n));
    const core = versions.find(fits) ?? [];
    // the way in: somebody complains about the black hole (not the one who speaks next)
    const first = core[0]?.speaker;
    const intro = rng.pick(CHAR_KEYS.filter((k) => k !== first));
    const hole = say(intro, 'v.break.hole');
    const withHole = hole ? versions.find((v) => v.length > 1 && v.length >= core.length - 1 && fits([hole, ...v])) : undefined;
    // the lines of the opening keep the sounds they have in the script
    const out = hole && withHole ? [...addLineSounds([hole], P), ...withHole] : [...core];
    // room for one more: somebody else has the last word (a bet already ends on its own)
    const speaker = out[out.length - 1]?.speaker;
    if (speaker && !activeThread(script)) {
      const n = out.length;
      if (add(out, rng.pick(CHAR_KEYS.filter((k) => k !== speaker)), `v.roast.${speaker}`)) out[n] = addLineSounds([out[n]], P)[0];
    }
    return number(out);
  }

  const lines: ScriptLine[] = [];
  add(lines, lead, 'v.break.lead');
  add(lines, last, 'v.break.last');
  if (withPet) {
    const owner = rng.pick(owners.filter((k) => k !== last).length ? owners.filter((k) => k !== last) : owners);
    const other = rng.pick(CHAR_KEYS.filter((k) => k !== owner));
    if (add(lines, owner, 'v.pet.say')) add(lines, other, 'v.pet.reply');
  } else {
    add(lines, lead, `v.roast.${last}`);
    add(lines, last, `v.roast.${lead}`);
  }
  return addLineSounds(number(lines), P);
}
