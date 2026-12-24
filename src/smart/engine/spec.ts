/** Turns the approved script and ending into what the race renderer draws (cast indexes, faces, movements). */
import {
  CHAR_KEYS,
  CLASSIC_FORMAT,
  EMOTION_MOOD,
  type CharKey,
  type EpisodeEnding,
  type EpisodeFormat,
  type EpisodeScript,
  type ScriptLine,
  type SmartEpisodeSpec,
  type SpecLine,
} from '../types';
import { hasPlaceholder } from './text';
import { threadSpec } from './thread';

const idx = (k: CharKey) => CHAR_KEYS.indexOf(k);

function specLine(l: ScriptLine): SpecLine {
  return { speaker: idx(l.speaker), text: l.text.trim(), mood: l.expression ?? EMOTION_MOOD[l.emotion], action: l.action, ...(l.sound ? { sound: l.sound } : {}) };
}

export function buildSpec(episode: number, script: EpisodeScript, ending: EpisodeEnding, recentHooks: string[] = [], format: EpisodeFormat = CLASSIC_FORMAT): SmartEpisodeSpec {
  // a story nobody hears is not mentioned on the track either
  const thread = format.startStory || format.midStory ? threadSpec(script) : undefined;
  return {
    recentHooks,
    ...(thread ? { thread } : {}),
    ...(format.title && format.titleText.trim() ? { title: format.titleText.trim() } : {}),
    ...(format.midStory ? { breakRoom: (ending.breakRoom ?? []).filter((l) => l.text.trim()).map(specLine) } : {}),
    episode,
    opening: format.startStory ? script.lines.filter((l) => l.text.trim()).map(specLine) : [],
    hook: { text: script.hook.trim(), speaker: idx(script.focus), mood: EMOTION_MOOD[script.lines[0]?.emotion ?? 'determined'] },
    victory: ending.victory.filter((l) => l.text.trim()).map(specLine),
    reaction: ending.reaction.filter((l) => l.text.trim()).map(specLine),
    cliffhanger: { text: ending.cliffhanger.text.trim(), speaker: idx(ending.cliffhanger.speaker), mood: EMOTION_MOOD[ending.cliffhanger.emotion] },
  };
}

/** problems that block rendering: empty script, unresolved {variables}, unknown speakers */
export function validateEpisodeText(script: EpisodeScript, ending?: EpisodeEnding | null): string[] {
  const errs: string[] = [];
  const lines = script.lines.filter((l) => l.text.trim());
  if (!lines.length) errs.push('The opening needs at least one line.');
  const all: Array<[string, string]> = [...script.lines.map((l, i) => [`Opening line ${i + 1}`, l.text] as [string, string]), ['Hook', script.hook]];
  if (ending) {
    (ending.breakRoom ?? []).forEach((l, i) => all.push([`Break room line ${i + 1}`, l.text]));
    ending.victory.forEach((l, i) => all.push([`Victory line ${i + 1}`, l.text]));
    ending.reaction.forEach((l, i) => all.push([`Reaction line ${i + 1}`, l.text]));
    all.push(['Cliffhanger', ending.cliffhanger.text]);
    all.push(['Title', ending.title]);
  }
  for (const [what, text] of all) if (hasPlaceholder(text)) errs.push(`${what} still contains a {variable}: "${text}"`);
  for (const l of script.lines) if (!CHAR_KEYS.includes(l.speaker)) errs.push(`Unknown speaker "${l.speaker}"`);
  return errs;
}
