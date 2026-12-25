/**
 * Smart Power Grid: the default character universe. These are the starting values; everything here is editable in
 * the dashboard and stored with the race history. The looks (costumes, colours) come from the race engine's
 * characters and are not changed. Family members, pets and other personal details are fictional. Birthdays start
 * empty: no birthday is assumed until one is entered in the profile editor.
 */
import { CAST } from '../simulations/power-quest/characters';
import type { CharacterProfile, CharKey } from './types';

const color = (k: CharKey) => CAST.find((c) => c.key === k)!.color;

export const DEFAULT_PROFILES: Record<CharKey, CharacterProfile> = {
  rex: {
    id: 'rex',
    name: 'Rex',
    color: color('rex'),
    appearance: 'Red ball, stars-and-stripes cap, cocky grin',
    traits: ['competitive', 'ambitious', 'confident', 'impatient', 'determined', 'occasionally arrogant', 'secretly caring'],
    speakingStyle: 'Short, punchy boasts; sarcastic; makes excuses after a loss, but not angry every time',
    expressions: ['Obviously.', 'Watch and learn.', 'Rocky believes in me.'],
    strengths: ['training discipline', 'never backs down'],
    weaknesses: ['hates losing', 'celebrates too early', 'has difficulty admitting mistakes'],
    interests: ['sports', 'training', 'trophies'],
    hobbies: ['training', 'sports', 'walking Rocky'],
    birthday: '',
    background: 'USA',
    family: [
      { role: 'sister', name: 'Mia', enabled: true },
      { role: 'brother', name: 'Max', enabled: true },
    ],
    friends: [],
    pets: [{ kind: 'dog', name: 'Rocky', enabled: true }],
    favouriteFood: 'cheeseburgers',
    goals: ['Become the greatest Power Quest champion'],
    fears: ['being embarrassed in front of others'],
    habits: ['takes Rocky for a walk before training', 'polishes his trophies'],
    emotionalBehaviour: 'Hides disappointment behind excuses; shows kindness, loyalty and even vulnerability when a friend is struggling',
    mood: 'confident',
    relationships: { carlos: 'friendly rival', robin: 'annoyed by the statistics', joye: 'biggest rival' },
    rivals: ['joye'],
    accessories: ['stars-and-stripes cap'],
    forms: ['classic'],
    transformations: [],
    personalEvents: [],
    dialogueCategories: ['signature'],
  },
  carlos: {
    id: 'carlos',
    name: 'Carlos',
    color: color('carlos'),
    appearance: 'Blue ball, sombrero, moustache',
    traits: ['optimistic', 'humorous', 'friendly', 'emotional', 'family-oriented', 'occasionally distracted', 'determined despite repeated failures'],
    speakingStyle: 'Friendly and upbeat; occasional natural Spanish (Vamos, Abuela, Hermana, Amigos, Ay); can be serious and sharp',
    expressions: ['Vamos!', 'Ay, amigos!', 'Familia first.'],
    strengths: ['never gives up', 'keeps everyone smiling'],
    weaknesses: ['distracted by family events', 'celebrates too early'],
    interests: ['food', 'family celebrations', 'lucky charms'],
    hobbies: ['family celebrations', 'cooking with Abuela', 'spending time with relatives'],
    birthday: '',
    background: 'Mexico',
    family: [
      { role: 'grandmother', name: 'Abuela Rosa', enabled: true },
      { role: 'sister', name: 'Lucía', enabled: true },
      { role: 'mother', name: 'Elena', enabled: true },
      { role: 'cousin', name: 'Mateo', enabled: true },
    ],
    friends: [],
    pets: [],
    favouriteFood: 'tacos al pastor',
    goals: ['Make his family proud', 'Bring a trophy home for the familia'],
    fears: ['letting the family down'],
    habits: ['carries a lucky charm', 'calls Abuela before every race'],
    emotionalBehaviour: 'Wears his heart on his sleeve; bounces back fast; has serious, intelligent and competitive moments',
    mood: 'happy',
    relationships: { rex: 'friendly rival', robin: 'trusts the calculations (sometimes)', joye: 'good friend' },
    rivals: ['rex'],
    accessories: ['sombrero', 'lucky charm'],
    forms: ['classic'],
    transformations: [],
    personalEvents: [],
    dialogueCategories: ['signature'],
  },
  robin: {
    id: 'robin',
    name: 'Robin',
    color: color('robin'),
    appearance: 'Green ball, alpine hat with a feather, round glasses',
    traits: ['intelligent', 'analytical', 'curious', 'creative', 'slightly absent-minded', 'helpful', 'occasionally overconfident about calculations'],
    speakingStyle: 'Precise, statistical, dry humour; overthinks simple things',
    expressions: ['Statistically speaking…', 'Fascinating.', 'I calculated this.'],
    strengths: ['calculations', 'strategy'],
    weaknesses: ['overthinks', 'distracted by experiments'],
    interests: ['science', 'puzzles', 'inventions'],
    hobbies: ['experiments', 'puzzles', 'books', 'coffee'],
    birthday: '',
    background: 'Germany',
    family: [{ role: 'sister', name: 'Ivy', enabled: true }],
    friends: [],
    pets: [{ kind: 'cat', name: 'Pixel', enabled: true }],
    favouriteFood: 'pretzels with strong coffee',
    goals: ['Understand the science behind winning', 'Prove the perfect race strategy exists'],
    fears: ['a problem without a solution'],
    habits: ['overthinks simple situations', 'starts a new idea before finishing the last one'],
    emotionalBehaviour: 'Usually logical; now and then decides with the heart instead of the statistics',
    mood: 'neutral',
    relationships: { rex: 'finds the boasting statistically unsupported', carlos: 'enjoys the snacks', joye: 'cannot model Joye' },
    rivals: ['rex'],
    accessories: ['alpine hat', 'round glasses'],
    forms: ['classic'],
    transformations: [],
    personalEvents: [],
    dialogueCategories: ['signature'],
  },
  joye: {
    id: 'joye',
    name: 'Joye',
    color: color('joye'),
    appearance: 'Yellow ball, slick hair, aviator sunglasses, gold chain',
    traits: ['relaxed', 'stylish', 'confident', 'independent', 'sarcastic', 'social', 'occasionally unpredictable'],
    speakingStyle: 'Laid-back, charming, a little flirty; sometimes confused, sometimes surprisingly sweet',
    expressions: ['How you doin’?', 'Cool.', 'Relax.'],
    strengths: ['stays calm', 'lucky timing'],
    weaknesses: ['relaxes too much', 'forgets commitments'],
    interests: ['music', 'social events', 'friends'],
    hobbies: ['music', 'social activities', 'fashion'],
    birthday: '',
    background: 'Italy',
    family: [{ role: 'brother', name: 'Leo', enabled: true }],
    friends: [{ role: 'friend', name: 'Luna', enabled: true }],
    pets: [{ kind: 'cat', name: 'Mochi', enabled: true }],
    favouriteFood: 'pizza margherita',
    goals: ['Win without appearing overly competitive'],
    fears: ['losing his cool in front of others'],
    habits: ['picks sunglasses for every occasion', 'occasionally has a date or a personal appointment'],
    emotionalBehaviour: 'Plays it cool; shows real empathy, disappointment and concern for friends',
    mood: 'happy',
    relationships: { rex: 'enjoys annoying Rex', carlos: 'good friend', robin: 'thinks Robin should relax' },
    rivals: ['rex'],
    accessories: ['aviator sunglasses', 'gold chain'],
    forms: ['classic'],
    transformations: [],
    personalEvents: [],
    dialogueCategories: ['signature'],
  },
};

export function defaultProfiles(): Record<CharKey, CharacterProfile> {
  return JSON.parse(JSON.stringify(DEFAULT_PROFILES)) as Record<CharKey, CharacterProfile>;
}

/** the enabled relative with this role, or null */
export function relative(p: CharacterProfile, role: string): string | null {
  const r = [...p.family, ...p.friends].find((x) => x.role === role && x.enabled && x.name.trim());
  return r ? r.name.trim() : null;
}

/** the first enabled pet's name, or null */
export function petName(p: CharacterProfile): string | null {
  const pet = p.pets.find((x) => x.enabled && x.name.trim());
  return pet ? pet.name.trim() : null;
}

/** birthdays the first version filled in without approval: cleared when an older saved file is upgraded */
export const OLD_DEFAULT_BIRTHDAYS: Record<CharKey, string> = { rex: '07-04', carlos: '09-16', robin: '03-14', joye: '11-22' };
