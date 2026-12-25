/**
 * Power Quest Arena: the 110-skill registry, rarities, compatibility (combo) and conflict rules, and the
 * authoritative power calculation. Everything here is pure and deterministic: the simulation, the final
 * calculation ceremony, the MVP analyser, the preflight and the tests all use these functions.
 */

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythical';
export const RARITIES: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary', 'mythical'];
export const RARITY_RANK: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3, mythical: 4 };
export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#b8c4cc',
  rare: '#4fc3f7',
  epic: '#c18cff',
  legendary: '#ffbf1f',
  mythical: '#ff4f9a',
};
export const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythical: 'Mythical' };

export type Element = 'flame' | 'frost' | 'storm' | 'nature' | 'shadow' | 'light' | 'arcane' | 'iron' | 'wind' | 'tide' | 'dark';
export const ELEMENT_COLOR: Record<Element, string> = {
  flame: '#ff6a3d',
  frost: '#7fdcff',
  storm: '#ffe14d',
  nature: '#5fd068',
  shadow: '#8c6bff',
  light: '#fff3b0',
  arcane: '#e06bff',
  iron: '#a9b8c6',
  wind: '#9ff5d8',
  tide: '#3d9bff',
  dark: '#d1335b',
};

/** add: +v · sub: −v · mul: ×v · pct: +v % (negative v = a reduction) */
export type Op = { kind: 'add' | 'sub' | 'mul' | 'pct'; v: number };

export interface Skill {
  id: string;
  name: string;
  element: Element;
  rarity: Rarity;
  op: Op;
  /** combo: when this skill is collected while `with` is already held, its effect becomes `op` */
  combo?: { with: string; op: Op };
  /** conflict: when collected while `with` is held (and no Harmony Charm), its effect becomes `op` */
  conflict?: { with: string; op: Op };
  /** held conflicts are neutralised (Harmony Charm) */
  ward?: boolean;
}

const add = (v: number): Op => ({ kind: 'add', v });
const sub = (v: number): Op => ({ kind: 'sub', v });
const mul = (v: number): Op => ({ kind: 'mul', v });
const pct = (v: number): Op => ({ kind: 'pct', v });

/** The complete library (110, 11 elements): 33 common, 26 rare, 22 epic, 20 legendary, 9 mythical. */
export const SKILLS: readonly Skill[] = [
  // ---- common: fixed addition and subtraction (beginner zone) ----
  { id: 'ember-spark', name: 'Ember Spark', element: 'flame', rarity: 'common', op: add(20) },
  { id: 'frost-bite', name: 'Frost Bite', element: 'frost', rarity: 'common', op: add(15) },
  { id: 'static-charge', name: 'Static Charge', element: 'storm', rarity: 'common', op: add(18) },
  { id: 'sprout', name: 'Sprout', element: 'nature', rarity: 'common', op: add(12) },
  { id: 'thorn-prick', name: 'Thorn Prick', element: 'nature', rarity: 'common', op: sub(10) },
  { id: 'shadow-step', name: 'Shadow Step', element: 'shadow', rarity: 'common', op: add(22) },
  { id: 'cursed-coin', name: 'Cursed Coin', element: 'shadow', rarity: 'common', op: sub(15) },
  { id: 'glimmer', name: 'Glimmer', element: 'light', rarity: 'common', op: add(15) },
  { id: 'mana-drop', name: 'Mana Drop', element: 'arcane', rarity: 'common', op: add(18) },
  { id: 'harmony-charm', name: 'Harmony Charm', element: 'arcane', rarity: 'common', op: add(8), ward: true },
  { id: 'iron-skin', name: 'Iron Skin', element: 'iron', rarity: 'common', op: add(25) },
  { id: 'rust', name: 'Rust', element: 'iron', rarity: 'common', op: sub(12) },
  { id: 'breeze', name: 'Breeze', element: 'wind', rarity: 'common', op: add(15) },
  { id: 'ripple', name: 'Ripple', element: 'tide', rarity: 'common', op: add(12) },
  { id: 'undertow', name: 'Undertow', element: 'tide', rarity: 'common', op: sub(18) },
  // ---- rare: percentages and larger additions (advanced zone) ----
  { id: 'fire-fist', name: 'Fire Fist', element: 'flame', rarity: 'rare', op: pct(20) },
  { id: 'blaze', name: 'Blaze', element: 'flame', rarity: 'rare', op: add(30) },
  { id: 'ice-shield', name: 'Ice Shield', element: 'frost', rarity: 'rare', op: pct(15) },
  { id: 'thunder-clap', name: 'Thunder Clap', element: 'storm', rarity: 'rare', op: pct(25) },
  { id: 'vine-whip', name: 'Vine Whip', element: 'nature', rarity: 'rare', op: add(35) },
  { id: 'night-veil', name: 'Night Veil', element: 'shadow', rarity: 'rare', op: pct(18) },
  { id: 'radiance', name: 'Radiance', element: 'light', rarity: 'rare', op: add(40) },
  { id: 'spell-echo', name: 'Spell Echo', element: 'arcane', rarity: 'rare', op: pct(22) },
  { id: 'steel-will', name: 'Steel Will', element: 'iron', rarity: 'rare', op: add(45) },
  { id: 'gale-rush', name: 'Gale Rush', element: 'wind', rarity: 'rare', op: pct(20) },
  { id: 'tidal-pull', name: 'Tidal Pull', element: 'tide', rarity: 'rare', op: add(38) },
  { id: 'mist-drain', name: 'Mist Drain', element: 'tide', rarity: 'rare', op: pct(-15) },
  // ---- epic: multipliers (advanced zone) ----
  { id: 'flame-spirit', name: 'Flame Spirit', element: 'flame', rarity: 'epic', op: mul(1.5) },
  { id: 'frozen-heart', name: 'Frozen Heart', element: 'frost', rarity: 'epic', op: mul(1.4) },
  { id: 'storm-caller', name: 'Storm Caller', element: 'storm', rarity: 'epic', op: mul(1.5) },
  { id: 'ancient-root', name: 'Ancient Root', element: 'nature', rarity: 'epic', op: mul(1.3) },
  { id: 'soul-thief', name: 'Soul Thief', element: 'shadow', rarity: 'epic', op: mul(1.6) },
  { id: 'holy-light', name: 'Holy Light', element: 'light', rarity: 'epic', op: mul(1.4) },
  { id: 'rune-mastery', name: 'Rune Mastery', element: 'arcane', rarity: 'epic', op: mul(1.5) },
  { id: 'titan-grip', name: 'Titan Grip', element: 'iron', rarity: 'epic', op: mul(1.3) },
  { id: 'cyclone', name: 'Cyclone', element: 'wind', rarity: 'epic', op: mul(1.4) },
  { id: 'drowned-curse', name: 'Drowned Curse', element: 'tide', rarity: 'epic', op: mul(0.7) },
  // ---- legendary: powerful multipliers with a combo partner and a conflict (legendary zone) ----
  {
    id: 'phoenix-rebirth',
    name: 'Phoenix Rebirth',
    element: 'flame',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'flame-spirit', op: mul(4) },
    conflict: { with: 'frozen-heart', op: mul(0.75) },
  },
  {
    id: 'thunder-god',
    name: 'Thunder God',
    element: 'storm',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'static-charge', op: mul(3.5) },
    conflict: { with: 'undertow', op: mul(0.8) },
  },
  {
    id: 'glacier-titan',
    name: 'Glacier Titan',
    element: 'frost',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'frozen-heart', op: mul(3.5) },
    conflict: { with: 'fire-fist', op: mul(0.75) },
  },
  {
    id: 'world-tree',
    name: 'World Tree',
    element: 'nature',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'sprout', op: mul(3) },
    conflict: { with: 'soul-thief', op: mul(0.8) },
  },
  {
    id: 'void-emperor',
    name: 'Void Emperor',
    element: 'shadow',
    rarity: 'legendary',
    op: mul(2.2),
    combo: { with: 'soul-thief', op: mul(3.5) },
    conflict: { with: 'holy-light', op: mul(0.6) },
  },
  {
    id: 'solar-crown',
    name: 'Solar Crown',
    element: 'light',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'holy-light', op: mul(3.2) },
    conflict: { with: 'night-veil', op: mul(0.75) },
  },
  {
    id: 'archmage-codex',
    name: 'Archmage Codex',
    element: 'arcane',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'rune-mastery', op: mul(3.5) },
    conflict: { with: 'cursed-coin', op: mul(0.8) },
  },
  {
    id: 'leviathan',
    name: 'Leviathan',
    element: 'tide',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'ripple', op: mul(3) },
    conflict: { with: 'static-charge', op: mul(0.7) },
  },
  {
    id: 'iron-colossus',
    name: 'Iron Colossus',
    element: 'iron',
    rarity: 'legendary',
    op: mul(1.8),
    combo: { with: 'iron-skin', op: mul(3) },
    conflict: { with: 'rust', op: mul(0.6) },
  },
  // ---- mythical ----
  { id: 'sky-dragon', name: 'Sky Dragon', element: 'wind', rarity: 'mythical', op: mul(3), combo: { with: 'gale-rush', op: mul(5) } },
  {
    id: 'chronos-hourglass',
    name: 'Chronos Hourglass',
    element: 'arcane',
    rarity: 'mythical',
    op: mul(2.5),
    combo: { with: 'spell-echo', op: mul(4) },
    conflict: { with: 'drowned-curse', op: mul(0.5) },
  },
  {
    id: 'abyssal-kraken',
    name: 'Abyssal Kraken',
    element: 'tide',
    rarity: 'mythical',
    op: mul(3),
    combo: { with: 'leviathan', op: mul(6) },
    conflict: { with: 'holy-light', op: mul(0.6) },
  },
  {
    id: 'starforged-halo',
    name: 'Starforged Halo',
    element: 'light',
    rarity: 'mythical',
    op: mul(3),
    combo: { with: 'radiance', op: mul(4.5) },
    conflict: { with: 'void-emperor', op: mul(0.5) },
  },

  // ======== expansion: 50 more skills (15 common, 12 rare, 10 epic, 9 legendary, 4 mythical) ========
  // ---- common ----
  { id: 'cinder', name: 'Cinder', element: 'flame', rarity: 'common', op: add(16) },
  { id: 'ash-cloud', name: 'Ash Cloud', element: 'flame', rarity: 'common', op: sub(12) },
  { id: 'snowflake', name: 'Snowflake', element: 'frost', rarity: 'common', op: add(14) },
  { id: 'hailstone', name: 'Hailstone', element: 'frost', rarity: 'common', op: add(20) },
  { id: 'jolt', name: 'Jolt', element: 'storm', rarity: 'common', op: add(16) },
  { id: 'short-circuit', name: 'Short Circuit', element: 'storm', rarity: 'common', op: sub(14) },
  { id: 'pollen-puff', name: 'Pollen Puff', element: 'nature', rarity: 'common', op: add(14) },
  { id: 'dusk-whisper', name: 'Dusk Whisper', element: 'shadow', rarity: 'common', op: add(18) },
  { id: 'moonbeam', name: 'Moonbeam', element: 'light', rarity: 'common', op: add(18) },
  { id: 'rune-scrap', name: 'Rune Scrap', element: 'arcane', rarity: 'common', op: add(14) },
  { id: 'hex-mark', name: 'Hex Mark', element: 'arcane', rarity: 'common', op: sub(14) },
  { id: 'copper-coil', name: 'Copper Coil', element: 'iron', rarity: 'common', op: add(20) },
  { id: 'dust-devil', name: 'Dust Devil', element: 'wind', rarity: 'common', op: add(13) },
  { id: 'headwind', name: 'Headwind', element: 'wind', rarity: 'common', op: sub(12) },
  { id: 'sea-spray', name: 'Sea Spray', element: 'tide', rarity: 'common', op: add(16) },
  // ---- rare ----
  { id: 'magma-burst', name: 'Magma Burst', element: 'flame', rarity: 'rare', op: pct(18) },
  { id: 'frost-nova', name: 'Frost Nova', element: 'frost', rarity: 'rare', op: add(36) },
  { id: 'brittle-frost', name: 'Brittle Frost', element: 'frost', rarity: 'rare', op: pct(-12) },
  { id: 'chain-lightning', name: 'Chain Lightning', element: 'storm', rarity: 'rare', op: pct(22) },
  { id: 'bloom', name: 'Bloom', element: 'nature', rarity: 'rare', op: pct(16) },
  { id: 'wither', name: 'Wither', element: 'nature', rarity: 'rare', op: pct(-12) },
  { id: 'eclipse-shard', name: 'Eclipse Shard', element: 'shadow', rarity: 'rare', op: add(42) },
  { id: 'prism-ray', name: 'Prism Ray', element: 'light', rarity: 'rare', op: pct(20) },
  { id: 'mana-surge', name: 'Mana Surge', element: 'arcane', rarity: 'rare', op: add(34) },
  { id: 'forge-hammer', name: 'Forge Hammer', element: 'iron', rarity: 'rare', op: pct(18) },
  { id: 'tailwind', name: 'Tailwind', element: 'wind', rarity: 'rare', op: add(32) },
  { id: 'coral-guard', name: 'Coral Guard', element: 'tide', rarity: 'rare', op: pct(16) },
  // ---- epic ----
  { id: 'inferno-core', name: 'Inferno Core', element: 'flame', rarity: 'epic', op: mul(1.45) },
  { id: 'permafrost', name: 'Permafrost', element: 'frost', rarity: 'epic', op: mul(1.35) },
  { id: 'tempest-eye', name: 'Tempest Eye', element: 'storm', rarity: 'epic', op: mul(1.4) },
  { id: 'wild-growth', name: 'Wild Growth', element: 'nature', rarity: 'epic', op: mul(1.45) },
  { id: 'hollow-curse', name: 'Hollow Curse', element: 'shadow', rarity: 'epic', op: mul(0.75) },
  { id: 'dawnbreaker', name: 'Dawnbreaker', element: 'light', rarity: 'epic', op: mul(1.5) },
  { id: 'arcane-nexus', name: 'Arcane Nexus', element: 'arcane', rarity: 'epic', op: mul(1.4) },
  { id: 'steel-bastion', name: 'Steel Bastion', element: 'iron', rarity: 'epic', op: mul(1.45) },
  { id: 'jet-stream', name: 'Jet Stream', element: 'wind', rarity: 'epic', op: mul(1.35) },
  { id: 'tsunami', name: 'Tsunami', element: 'tide', rarity: 'epic', op: mul(1.5) },
  // ---- legendary ----
  {
    id: 'volcano-lord',
    name: 'Volcano Lord',
    element: 'flame',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'inferno-core', op: mul(3.5) },
    conflict: { with: 'permafrost', op: mul(0.75) },
  },
  {
    id: 'frost-empress',
    name: 'Frost Empress',
    element: 'frost',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'snowflake', op: mul(3) },
    conflict: { with: 'magma-burst', op: mul(0.75) },
  },
  {
    id: 'storm-titan',
    name: 'Storm Titan',
    element: 'storm',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'chain-lightning', op: mul(3.5) },
    conflict: { with: 'coral-guard', op: mul(0.8) },
  },
  {
    id: 'gaia-heart',
    name: 'Gaia Heart',
    element: 'nature',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'wild-growth', op: mul(3.5) },
    conflict: { with: 'wither', op: mul(0.6) },
  },
  {
    id: 'umbral-reaper',
    name: 'Umbral Reaper',
    element: 'shadow',
    rarity: 'legendary',
    op: mul(2.2),
    combo: { with: 'dusk-whisper', op: mul(3.2) },
    conflict: { with: 'prism-ray', op: mul(0.7) },
  },
  {
    id: 'celestial-lance',
    name: 'Celestial Lance',
    element: 'light',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'moonbeam', op: mul(3) },
    conflict: { with: 'hollow-curse', op: mul(0.6) },
  },
  {
    id: 'grand-grimoire',
    name: 'Grand Grimoire',
    element: 'arcane',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'mana-surge', op: mul(3.2) },
    conflict: { with: 'hex-mark', op: mul(0.75) },
  },
  {
    id: 'adamant-golem',
    name: 'Adamant Golem',
    element: 'iron',
    rarity: 'legendary',
    op: mul(1.8),
    combo: { with: 'copper-coil', op: mul(3) },
    conflict: { with: 'short-circuit', op: mul(0.7) },
  },
  {
    id: 'hurricane-king',
    name: 'Hurricane King',
    element: 'wind',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'tailwind', op: mul(3.2) },
    conflict: { with: 'headwind', op: mul(0.7) },
  },
  // ---- mythical ----
  {
    id: 'sunfire-seraph',
    name: 'Sunfire Seraph',
    element: 'flame',
    rarity: 'mythical',
    op: mul(3),
    combo: { with: 'volcano-lord', op: mul(5) },
    conflict: { with: 'frost-empress', op: mul(0.5) },
  },
  {
    id: 'primal-behemoth',
    name: 'Primal Behemoth',
    element: 'nature',
    rarity: 'mythical',
    op: mul(2.8),
    combo: { with: 'gaia-heart', op: mul(5) },
    conflict: { with: 'umbral-reaper', op: mul(0.5) },
  },
  {
    id: 'void-singularity',
    name: 'Void Singularity',
    element: 'shadow',
    rarity: 'mythical',
    op: mul(3),
    combo: { with: 'eclipse-shard', op: mul(4.5) },
    conflict: { with: 'celestial-lance', op: mul(0.5) },
  },
  {
    id: 'aurora-wyrm',
    name: 'Aurora Wyrm',
    element: 'frost',
    rarity: 'mythical',
    op: mul(3),
    combo: { with: 'permafrost', op: mul(4.5) },
    conflict: { with: 'inferno-core', op: mul(0.5) },
  },

  // ======== the Dark element: 10 skills (3 common, 2 rare, 2 epic, 2 legendary, 1 mythical) ========
  { id: 'dark-pulse', name: 'Dark Pulse', element: 'dark', rarity: 'common', op: add(17) },
  { id: 'dread-spark', name: 'Dread Spark', element: 'dark', rarity: 'common', op: add(19) },
  { id: 'grim-omen', name: 'Grim Omen', element: 'dark', rarity: 'common', op: sub(13) },
  { id: 'abyss-gaze', name: 'Abyss Gaze', element: 'dark', rarity: 'rare', op: pct(21) },
  { id: 'soul-rot', name: 'Soul Rot', element: 'dark', rarity: 'rare', op: pct(-13) },
  { id: 'dark-pact', name: 'Dark Pact', element: 'dark', rarity: 'epic', op: mul(1.55) },
  { id: 'dread-aura', name: 'Dread Aura', element: 'dark', rarity: 'epic', op: mul(1.4) },
  {
    id: 'dark-overlord',
    name: 'Dark Overlord',
    element: 'dark',
    rarity: 'legendary',
    op: mul(2.1),
    combo: { with: 'dark-pact', op: mul(3.6) },
    conflict: { with: 'radiance', op: mul(0.7) },
  },
  {
    id: 'night-tyrant',
    name: 'Night Tyrant',
    element: 'dark',
    rarity: 'legendary',
    op: mul(2),
    combo: { with: 'dark-pulse', op: mul(3.2) },
    conflict: { with: 'glimmer', op: mul(0.75) },
  },
  {
    id: 'eternal-darkness',
    name: 'Eternal Darkness',
    element: 'dark',
    rarity: 'mythical',
    op: mul(3),
    combo: { with: 'dark-overlord', op: mul(5.5) },
    conflict: { with: 'starforged-halo', op: mul(0.5) },
  },
];

/** Not a collectable skill: the flat bonus the first ball into the arena gets, applied last in its calculation. */
export const FIRST_FINISH_ID = 'first-finish';
export const FIRST_FINISH_BONUS = 100;
export const FIRST_FINISH: Skill = { id: FIRST_FINISH_ID, name: 'First Finish', element: 'light', rarity: 'legendary', op: add(FIRST_FINISH_BONUS) };

/** the same in a sprint with a single gate: enough to turn the race, not enough to decide it alone */
export const SPRINT_FINISH_ID = 'first-finish-sprint';
export const SPRINT_FINISH_BONUS = 15;
export const SPRINT_FINISH: Skill = { ...FIRST_FINISH, id: SPRINT_FINISH_ID, op: add(SPRINT_FINISH_BONUS) };
export const isFinishBonus = (id: string): boolean => id === FIRST_FINISH_ID || id === SPRINT_FINISH_ID;

export const SKILL_BY_ID: ReadonlyMap<string, Skill> = new Map([...SKILLS, FIRST_FINISH, SPRINT_FINISH].map((s) => [s.id, s]));

export function skill(id: string): Skill {
  const s = SKILL_BY_ID.get(id);
  if (!s) throw new Error(`Unknown skill ${id}`);
  return s;
}

export function skillsOf(rarity: Rarity): Skill[] {
  return SKILLS.filter((s) => s.rarity === rarity);
}

/** "+8", "−4", "×1.5", "+20%", "−15%" */
export function opText(op: Op): string {
  const n = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));
  switch (op.kind) {
    case 'add':
      return `+${n(op.v)}`;
    case 'sub':
      return `−${n(op.v)}`;
    case 'mul':
      return `×${n(op.v)}`;
    default:
      return op.v >= 0 ? `+${n(op.v)}%` : `−${n(-op.v)}%`;
  }
}

/** Applies one operation; power is a whole number and never negative. */
export function applyOp(power: number, op: Op): number {
  let p = power;
  if (op.kind === 'add') p += op.v;
  else if (op.kind === 'sub') p -= op.v;
  else if (op.kind === 'mul') p *= op.v;
  else p *= 1 + op.v / 100;
  return Math.max(0, Math.round(p));
}

export type Activation = 'normal' | 'combo' | 'conflict' | 'warded';

export interface CalcStep {
  skill: Skill;
  /** the effect actually applied */
  op: Op;
  activation: Activation;
  /** the partner skill that triggered the combo / conflict (or the conflict the ward prevented) */
  partner?: Skill;
  before: number;
  after: number;
}

/** Effect of `s` when collected while `held` are already owned (collection order matters). */
export function effectFor(s: Skill, held: ReadonlySet<string>): { op: Op; activation: Activation; partner?: Skill } {
  if (s.combo && held.has(s.combo.with)) return { op: s.combo.op, activation: 'combo', partner: skill(s.combo.with) };
  if (s.conflict && held.has(s.conflict.with)) {
    if (held.has('harmony-charm')) return { op: s.op, activation: 'warded', partner: skill(s.conflict.with) };
    return { op: s.conflict.op, activation: 'conflict', partner: skill(s.conflict.with) };
  }
  return { op: s.op, activation: 'normal' };
}

/** Authoritative calculation: skills in collection order from `start`. */
export function calculate(ids: readonly string[], start: number): { steps: CalcStep[]; final: number } {
  const held = new Set<string>();
  let p = start;
  const steps: CalcStep[] = [];
  for (const id of ids) {
    const s = skill(id);
    const e = effectFor(s, held);
    const before = p;
    p = applyOp(p, e.op);
    steps.push({ skill: s, op: e.op, activation: e.activation, partner: e.partner, before, after: p });
    held.add(id);
  }
  return { steps, final: p };
}

export interface MvpResult {
  skill: Skill;
  /** position in the collection order */
  index: number;
  /** power gained at the moment it was applied (after − before) */
  immediate: number;
  /** actual final power − final power recalculated without this skill */
  contribution: number;
  activation: Activation;
  partner?: Skill;
  /** skills whose combo this one enabled */
  enables: Skill[];
  /** conflicts this one prevented (Harmony Charm) */
  prevents: Skill[];
  op: Op;
}

/**
 * MVP analyser: for every collected skill, recalculates the final power with that skill removed (the rest
 * keeps its order; combos and conflicts are re-evaluated). The MVP is the largest positive difference;
 * ties go to the rarer skill, then the earlier one. No positive contribution → no MVP.
 */
export function mvpSkill(ids: readonly string[], start: number): MvpResult | null {
  const actual = calculate(ids, start);
  let best: MvpResult | null = null;
  ids.forEach((id, i) => {
    // the first-finish bonus is a race reward, not a skill: it is never the MVP
    if (isFinishBonus(id)) return;
    const without = calculate([...ids.slice(0, i), ...ids.slice(i + 1)], start).final;
    const contribution = actual.final - without;
    if (contribution <= 0) return;
    const st = actual.steps[i];
    const later = actual.steps.slice(i + 1);
    const cand: MvpResult = {
      skill: st.skill,
      index: i,
      immediate: st.after - st.before,
      contribution,
      activation: st.activation,
      partner: st.partner,
      enables: later.filter((q) => q.activation === 'combo' && q.partner?.id === id).map((q) => q.skill),
      prevents: st.skill.ward ? later.filter((q) => q.activation === 'warded').map((q) => q.skill) : [],
      op: st.op,
    };
    if (!best || cand.contribution > best.contribution || (cand.contribution === best.contribution && RARITY_RANK[cand.skill.rarity] > RARITY_RANK[best.skill.rarity])) best = cand;
  });
  return best;
}

/** A combo / conflict that collecting `s` would trigger for an owner of `held` (for the preview). */
export function potential(s: Skill, held: ReadonlySet<string>): { kind: 'combo' | 'conflict'; partner: Skill; op: Op } | null {
  const e = effectFor(s, held);
  if (e.activation === 'combo' || e.activation === 'conflict') return { kind: e.activation, partner: e.partner!, op: e.op };
  return null;
}

/** "important" steps get a longer reveal in the ceremony */
export function isImportant(st: CalcStep): boolean {
  return RARITY_RANK[st.skill.rarity] >= 3 || st.activation !== 'normal';
}
