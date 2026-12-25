/** Turns the approved script and ending into what the race renderer draws (cast indexes, faces, movements). */
import {
  CHAR_KEYS,
  CLASSIC_FORMAT,
  DEFAULT_TITLE,
  EMOTION_MOOD,
  type CharKey,
  type EpisodeEnding,
  type EpisodeFormat,
  type EpisodeScript,
  type ScriptLine,
  type SmartEpisodeSpec,
  SpecBet,
  type SpecLine,
} from '../types';
import { BET_CARDS, OTHER_PAYS } from '../library/betCards';
import { loserActs, LOSERS } from '../library/losers';
import { ACTS } from '../library/acts';
import { PLEAS } from '../library/pleas';
import { ROASTS } from '../library/roasts';
import { hasPlaceholder } from './text';
import { activeThread, threadSpec } from './thread';

/** the quick format's course: one stop per zone, so the payoff comes before anybody is tired */
const QUICK_FORKS = 3;
/** the sprint's: one gate, then home */
const SPRINT_FORKS = 1;

const idx = (k: CharKey) => CHAR_KEYS.indexOf(k);

function specLine(l: ScriptLine): SpecLine {
  return { speaker: idx(l.speaker), text: l.text.trim(), mood: l.expression ?? EMOTION_MOOD[l.emotion], action: l.action, ...(l.sound ? { sound: l.sound } : {}) };
}

/** the bet opens the video on a card: in the quick format, in place of the standard title, unless a scene before the race tells it */
export function betOnCard(script: EpisodeScript, format: EpisodeFormat): boolean {
  const th = activeThread(script);
  return !!th && !!BET_CARDS[th.bet.id] && format.quickPace !== false && !format.startStory && format.title && format.titleText.trim() === DEFAULT_TITLE;
}

/** the short format: whoever loses has to do it */
function loserPays(id: string, focus: number, other: number): Pick<SpecBet, 'lose' | 'acts' | 'open' | 'roast' | 'panic'> {
  const b = LOSERS[id];
  return {
    lose: b.label,
    panic: b.panic,
    acts: loserActs(id),
    open: [
      { speaker: focus, text: b.open[0], mood: 'shock' },
      { speaker: other, text: b.open[1], mood: 'shock' },
    ],
    roast: b.race.map(([w, text], i) => ({ speaker: w === 'f' ? focus : other, text, mood: i ? ('smug' as const) : ('shock' as const) })),
  };
}

export function buildSpec(
  episode: number,
  script: EpisodeScript,
  ending: EpisodeEnding,
  recentHooks: string[] = [],
  format: EpisodeFormat = CLASSIC_FORMAT,
  champion?: { who: CharKey; streak: number } | null,
): SmartEpisodeSpec {
  // a story nobody hears is not mentioned on the track either (the break room only has time for a bet)
  const card0 = betOnCard(script, format);
  const thread = format.startStory || card0 || (format.midStory && activeThread(script)) ? threadSpec(script) : undefined;
  const told = thread && format.quickPace !== false ? activeThread(script) : null;
  const card = told ? BET_CARDS[told.bet.id] : undefined;
  // nothing between the bet and its payoff but the race
  const sprint = card0 && !format.midStory;
  return {
    recentHooks,
    ...(told && card
      ? {
          bet: {
            ...card,
            acts: ACTS[told.bet.id],
            focus: idx(told.focus),
            other: idx(told.other),
            otherPays: OTHER_PAYS.has(told.bet.id),
            card: card0,
            plea: PLEAS[told.bet.id],
            roast: ROASTS[told.bet.id].map(([w, text], i) => ({
              speaker: idx(w === 'f' ? told.focus : told.other),
              text,
              mood: w === 'f' ? ('shock' as const) : i ? ('smug' as const) : ('happy' as const),
            })),
            ...(sprint ? loserPays(told.bet.id, idx(told.focus), idx(told.other)) : {}),
          },
        }
      : {}),
    ...(thread ? { thread } : {}),
    ...(format.quickPace !== false
      ? {
          quickPace: true,
          forks: sprint ? SPRINT_FORKS : QUICK_FORKS,
          ...(sprint ? { sprint: true } : {}),
          ...(champion ? { champion: { who: idx(champion.who), streak: champion.streak } } : {}),
        }
      : {}),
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

/** the pure race (story mode off): no script, no lines, no bet; only the opening title can be on screen */
export function buildPureSpec(recentHooks: string[], format: Pick<EpisodeFormat, 'title' | 'titleText'>): SmartEpisodeSpec {
  return {
    pure: true,
    quickPace: true,
    recentHooks,
    ...(format.title && format.titleText.trim() ? { title: format.titleText.trim() } : {}),
    episode: 0,
    opening: [],
    hook: { text: '', speaker: 0, mood: 'normal' },
    victory: [],
    reaction: [],
    cliffhanger: { text: '', speaker: 0, mood: 'normal' },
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
