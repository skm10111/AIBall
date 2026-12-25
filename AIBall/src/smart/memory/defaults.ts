/**
 * Starting values for the character universe: the six relationships (gradual, editable baselines), the four running
 * jokes from the franchise bible, and an empty memory book. Everything here is editable in the dashboard.
 */
import { CHAR_KEYS, type CharKey } from '../types';
import { DEFAULT_MEMORY_SETTINGS, type MemoryState, type RelDim, type Relationship, type RunningJoke } from './types';

export const pairKey = (a: CharKey, b: CharKey) => [a, b].sort().join('+');

export function pairs(): Array<[CharKey, CharKey]> {
  const out: Array<[CharKey, CharKey]> = [];
  for (let i = 0; i < CHAR_KEYS.length; i++) for (let j = i + 1; j < CHAR_KEYS.length; j++) out.push([CHAR_KEYS[i], CHAR_KEYS[j]]);
  return out;
}

/** baseline scores (0–100): friendship, rivalry, respect, trust, teasing */
const BASE: Record<string, Record<RelDim, number>> = {
  [pairKey('rex', 'joye')]: { friendship: 40, rivalry: 65, respect: 45, trust: 40, teasing: 60 },
  [pairKey('rex', 'carlos')]: { friendship: 50, rivalry: 45, respect: 40, trust: 45, teasing: 60 },
  [pairKey('rex', 'robin')]: { friendship: 40, rivalry: 40, respect: 45, trust: 40, teasing: 45 },
  [pairKey('carlos', 'robin')]: { friendship: 65, rivalry: 20, respect: 55, trust: 60, teasing: 30 },
  [pairKey('carlos', 'joye')]: { friendship: 70, rivalry: 25, respect: 50, trust: 60, teasing: 40 },
  [pairKey('robin', 'joye')]: { friendship: 50, rivalry: 30, respect: 45, trust: 45, teasing: 55 },
};

export function baseline(pair: string): Record<RelDim, number> {
  return { ...(BASE[pair] ?? { friendship: 50, rivalry: 30, respect: 45, trust: 45, teasing: 40 }) };
}

export function defaultRelationships(): Record<string, Relationship> {
  const out: Record<string, Relationship> = {};
  for (const [a, b] of pairs()) {
    const pair = pairKey(a, b);
    const [x, y] = pair.split('+') as [CharKey, CharKey];
    out[pair] = { pair, a: x, b: y, scores: baseline(pair), disagreements: [], shared: [], recent: [], lastFeatured: 0 };
  }
  return out;
}

const joke = (j: Omit<RunningJoke, 'originalEpisode' | 'originalDialogue' | 'lastUsed' | 'uses' | 'variationUse' | 'active'>): RunningJoke => ({
  ...j,
  originalEpisode: 0,
  originalDialogue: '',
  lastUsed: 0,
  uses: 0,
  variationUse: {},
  active: true,
});

/** the four recurring jokes; {pet} / {sister} come from the owner's profile (a joke whose pet is off is not used) */
export function defaultJokes(): RunningJoke[] {
  return [
    joke({
      id: 'joke-rex-pet',
      owner: 'rex',
      chars: ['rex'],
      title: '{pet} causes trouble before big races',
      category: 'pet',
      context: "Rex's dog keeps causing small disasters right before important races.",
      hook: 'Can Rex win anyway?',
      cliff: 'Will {pet} let Rex race in peace next time?',
      cooldown: 10,
      variations: [
        [
          { by: 'owner', text: '[frustrated] {pet} stole my lucky cap. Again.' },
          { by: 'other', text: '[smug] Maybe {pet} wants to race instead.' },
          { by: 'owner', text: "[determined] {pet} can watch. I'll win." },
        ],
        [
          { by: 'owner', text: '[confused] {pet} hid my training notes. All of them.' },
          { by: 'other', text: '[smug] Smart dog. Those notes were bad.' },
          { by: 'owner', text: '[angry] I know them by heart anyway!' },
        ],
        [
          { by: 'owner', text: '[determined] Nobody touches my lucky cap today.' },
          { by: 'other', text: '[smug] Not even {pet}?' },
          { by: 'owner', text: '[angry] Especially {pet}!' },
        ],
        [
          { by: 'owner', text: '[frustrated] {pet} woke me at five. Morning training, cancelled.' },
          { by: 'other', text: '[happy] Sounds like {pet} is the coach now.' },
          { by: 'owner', text: '[determined] Then the coach wants a trophy.' },
        ],
        [
          { by: 'owner', text: '[confused] {pet} fell asleep on my trophy shelf.' },
          { by: 'other', text: "[smug] Maybe {pet}'s guarding the empty spot." },
          { by: 'owner', text: '[determined] Not empty for long.' },
        ],
      ],
    }),
    joke({
      id: 'joke-carlos-charm',
      owner: 'carlos',
      chars: ['carlos'],
      title: "Carlos's lucky charms",
      category: 'lucky-charm',
      context: 'Carlos keeps bringing new lucky charms, with new rules every time.',
      hook: 'Will the lucky charm work this time?',
      cliff: 'Can Carlos prove his lucky charm works?',
      cooldown: 10,
      variations: [
        [
          { by: 'owner', text: '[excited] My new lucky charm only works on Tuesdays.' },
          { by: 'other', text: "[smug] Carlos. It's not Tuesday." },
          { by: 'owner', text: '[determined] Ay... then I win with talent!' },
        ],
        [
          { by: 'owner', text: '[nervous] I forgot to charge my lucky charm!' },
          { by: 'other', text: "[confused] Lucky charms don't need charging." },
          { by: 'owner', text: '[proud] This one is modern, amigo.' },
        ],
        [
          { by: 'owner', text: '[sad] {sister} borrowed my lucky charm. Today of all days!' },
          { by: 'other', text: '[caring] You still have your moustache.' },
          { by: 'owner', text: '[happy] True! The moustache never fails.' },
        ],
        [
          { by: 'owner', text: "[caring] Abuela says I don't need a lucky charm." },
          { by: 'other', text: '[happy] Abuela is right.' },
          { by: 'owner', text: '[smug] So I brought three. Just in case.' },
        ],
      ],
    }),
    joke({
      id: 'joke-robin-calc',
      owner: 'robin',
      chars: ['robin'],
      title: 'Robin overcalculates everything',
      category: 'experiment',
      context: 'Robin calculates every detail and still misses the obvious one.',
      hook: 'Will the calculations hold up?',
      cliff: "Will Robin's calculations finally pay off?",
      cooldown: 10,
      variations: [
        [
          { by: 'owner', text: '[proud] I calculated everything. Except the starting time.' },
          { by: 'other', text: '[smug] So you calculated being late?' },
          { by: 'owner', text: '[frustrated] Within an acceptable margin!' },
        ],
        [
          { by: 'owner', text: '[neutral] I calculated my odds of winning. I forgot breakfast.' },
          { by: 'other', text: '[happy] Your odds just dropped.' },
          { by: 'owner', text: '[determined] Hunger improves focus. Probably.' },
        ],
        [
          { by: 'owner', text: '[proud] I made a spreadsheet to choose lunch.' },
          { by: 'other', text: '[confused] What did it choose?' },
          { by: 'owner', text: '[sad] It crashed. I had a pretzel.' },
        ],
        [
          { by: 'owner', text: '[frustrated] {pet} walked on the keyboard. My calculations are gone.' },
          { by: 'other', text: '[smug] Maybe {pet} knew something.' },
          { by: 'owner', text: "[determined] Fine. Today I race on instinct. Don't tell anyone." },
        ],
      ],
    }),
    joke({
      id: 'joke-joye-shades',
      owner: 'joye',
      chars: ['joye'],
      title: "Joye's sunglasses come first",
      category: 'accessory',
      context: 'Joye treats the sunglasses as more important than the race.',
      hook: 'Can the sunglasses stay undefeated?',
      cliff: 'Can Joye win in style next time?',
      cooldown: 10,
      variations: [
        [
          { by: 'owner', text: '[smug] My sunglasses remain undefeated.' },
          { by: 'other', text: "[confused] Joye, sunglasses can't race." },
          { by: 'owner', text: "[smug] That's why they never lose." },
        ],
        [
          { by: 'owner', text: '[nervous] I need new sunglasses for the trophy photo.' },
          { by: 'other', text: "[smug] You haven't won the trophy yet." },
          { by: 'owner', text: '[smug] Details. The photo matters.' },
        ],
        [
          { by: 'owner', text: '[confident] These sunglasses improve my concentration.' },
          { by: 'other', text: "[neutral] It's cloudy, Joye." },
          { by: 'owner', text: '[smug] Exactly. Maximum concentration.' },
        ],
        [
          { by: 'owner', text: '[happy] Choosing sunglasses took me an hour.' },
          { by: 'other', text: '[frustrated] And the race strategy?' },
          { by: 'owner', text: '[smug] Five minutes. Priorities.' },
        ],
      ],
    }),
  ];
}

export function emptyNext(): MemoryState['next'] {
  return { memoryId: '', eventId: '', jokeId: '', arcId: '', promiseId: '' };
}

export function defaultMemoryState(): MemoryState {
  return {
    memories: [],
    promises: [],
    arcs: [],
    relationships: defaultRelationships(),
    jokes: defaultJokes(),
    events: [],
    audience: [],
    settings: structuredClone(DEFAULT_MEMORY_SETTINGS),
    next: emptyNext(),
  };
}

/** fills what an older saved state lacks (new jokes, relationships, settings) without touching what exists */
export function completeMemoryState(m: Partial<MemoryState> | undefined): MemoryState {
  const def = defaultMemoryState();
  if (!m) return def;
  const rel = { ...def.relationships };
  for (const [k, v] of Object.entries(m.relationships ?? {})) rel[k] = { ...rel[k], ...v, scores: { ...(rel[k]?.scores ?? baseline(k)), ...(v?.scores ?? {}) } };
  const jokes = [...(m.jokes ?? [])];
  for (const j of def.jokes) if (!jokes.some((x) => x.id === j.id)) jokes.push(j);
  return {
    memories: m.memories ?? [],
    promises: m.promises ?? [],
    arcs: m.arcs ?? [],
    relationships: rel,
    jokes,
    events: m.events ?? [],
    audience: m.audience ?? [],
    settings: { ...def.settings, ...(m.settings ?? {}), cooldowns: { ...def.settings.cooldowns, ...(m.settings?.cooldowns ?? {}) } },
    next: { ...def.next, ...(m.next ?? {}) },
  };
}
