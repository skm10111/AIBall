import { box, circle, polygon, regularPolygon, type Shape } from '../rigid/shapes';
import type { ObjectKind } from '../../types/templateParams';
import { MATERIAL } from '../../types/simulation';

export type ObjectFamily = 'geometric' | 'gem' | 'organic' | 'space' | 'sweet' | 'character';

export interface ObjectDef {
  kind: ObjectKind;
  name: string;
  family: ObjectFamily;
  /** true if the collision shape is a circle (works with every mechanic, incl. arcs) */
  round: boolean;
  density: number;
  friction: number;
  restitution: number;
  /** collision sound material */
  material: number;
  /** collision geometry for a nominal radius r */
  shape(r: number): Shape;
}

const capsulePoints = (r: number): number[] => {
  // capsule (stadium) approximated by a convex 12-gon: half length r, radius 0.55 r
  const rr = r * 0.55;
  const hl = r * 0.45;
  const pts: number[] = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(hl + Math.cos(a) * rr, Math.sin(a) * rr);
  }
  for (let i = 0; i <= 5; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(-hl + Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return pts;
};

export const OBJECTS: Record<ObjectKind, ObjectDef> = {
  circle: { kind: 'circle', name: 'Ball', family: 'geometric', round: true, density: 1, friction: 0.3, restitution: 0.7, material: MATERIAL.rubber, shape: (r) => circle(r) },
  square: { kind: 'square', name: 'Cube', family: 'geometric', round: false, density: 1, friction: 0.45, restitution: 0.4, material: MATERIAL.wood, shape: (r) => box(r * 1.65, r * 1.65) },
  triangle: { kind: 'triangle', name: 'Triangle', family: 'geometric', round: false, density: 1, friction: 0.45, restitution: 0.4, material: MATERIAL.wood, shape: (r) => regularPolygon(3, r * 1.18) },
  pentagon: { kind: 'pentagon', name: 'Pentagon', family: 'geometric', round: false, density: 1, friction: 0.4, restitution: 0.45, material: MATERIAL.wood, shape: (r) => regularPolygon(5, r * 1.05) },
  hexagon: { kind: 'hexagon', name: 'Hexagon', family: 'geometric', round: false, density: 1, friction: 0.4, restitution: 0.5, material: MATERIAL.metal, shape: (r) => regularPolygon(6, r * 1.03) },
  octagon: { kind: 'octagon', name: 'Octagon', family: 'geometric', round: false, density: 1, friction: 0.35, restitution: 0.55, material: MATERIAL.metal, shape: (r) => regularPolygon(8, r * 1.02) },
  // stars and other concave visuals collide with their convex hull (the outer points)
  star: { kind: 'star', name: 'Star', family: 'gem', round: false, density: 0.9, friction: 0.35, restitution: 0.6, material: MATERIAL.crystal, shape: (r) => regularPolygon(5, r * 1.12) },
  diamond: {
    kind: 'diamond',
    name: 'Diamond',
    family: 'gem',
    round: false,
    density: 1.3,
    friction: 0.25,
    restitution: 0.55,
    material: MATERIAL.glass,
    shape: (r) => polygon([0, -r * 1.2, r * 0.85, 0, 0, r * 1.2, -r * 0.85, 0]),
  },
  crystal: {
    kind: 'crystal',
    name: 'Crystal',
    family: 'gem',
    round: false,
    density: 1.2,
    friction: 0.25,
    restitution: 0.5,
    material: MATERIAL.crystal,
    shape: (r) => polygon([0, -r * 1.3, r * 0.6, -r * 0.55, r * 0.6, r * 0.75, 0, r * 1.15, -r * 0.6, r * 0.75, -r * 0.6, -r * 0.55]),
  },
  capsule: { kind: 'capsule', name: 'Capsule', family: 'geometric', round: false, density: 1, friction: 0.3, restitution: 0.5, material: MATERIAL.rubber, shape: (r) => polygon(capsulePoints(r)) },
  ring: { kind: 'ring', name: 'Ring', family: 'geometric', round: true, density: 0.7, friction: 0.3, restitution: 0.75, material: MATERIAL.metal, shape: (r) => circle(r) },
  fruit: { kind: 'fruit', name: 'Fruit', family: 'organic', round: true, density: 1, friction: 0.4, restitution: 0.45, material: MATERIAL.rubber, shape: (r) => circle(r) },
  planet: { kind: 'planet', name: 'Planet', family: 'space', round: true, density: 1.5, friction: 0.2, restitution: 0.6, material: MATERIAL.metal, shape: (r) => circle(r) },
  bubble: { kind: 'bubble', name: 'Bubble', family: 'organic', round: true, density: 0.4, friction: 0.1, restitution: 0.9, material: MATERIAL.glass, shape: (r) => circle(r) },
  candy: { kind: 'candy', name: 'Candy', family: 'sweet', round: true, density: 0.9, friction: 0.35, restitution: 0.6, material: MATERIAL.glass, shape: (r) => circle(r) },
  emoji: { kind: 'emoji', name: 'Emoji', family: 'character', round: true, density: 1, friction: 0.35, restitution: 0.65, material: MATERIAL.rubber, shape: (r) => circle(r) },
};

export const ROUND_KINDS: readonly ObjectKind[] = (Object.keys(OBJECTS) as ObjectKind[]).filter((k) => OBJECTS[k].round);
export const POLY_KINDS: readonly ObjectKind[] = (Object.keys(OBJECTS) as ObjectKind[]).filter((k) => !OBJECTS[k].round);

export function objectFamily(kind: string): ObjectFamily {
  return (OBJECTS as Record<string, ObjectDef>)[kind]?.family ?? 'geometric';
}

// ---- evolution chains (Drop & Merge, Shape Evolution) ----------------------------------------------------

export interface EvolutionLevel {
  name: string;
  /** drawing / collision kind */
  kind: ObjectKind;
  /** decoration variant passed to the drawer (fruit type, planet style …) */
  tag: number;
  color: string;
  color2: string;
}

export const EVOLUTIONS: Record<string, EvolutionLevel[]> = {
  fruit: [
    { name: 'Cherry', kind: 'fruit', tag: 0, color: '#d7263d', color2: '#5a8f29' },
    { name: 'Strawberry', kind: 'fruit', tag: 1, color: '#ff3b5c', color2: '#3fa34d' },
    { name: 'Grape', kind: 'fruit', tag: 2, color: '#7b2cbf', color2: '#55a630' },
    { name: 'Orange', kind: 'fruit', tag: 3, color: '#ff8c1a', color2: '#3fa34d' },
    { name: 'Apple', kind: 'fruit', tag: 4, color: '#e63946', color2: '#2d6a4f' },
    { name: 'Peach', kind: 'fruit', tag: 5, color: '#ffb085', color2: '#52b788' },
    { name: 'Pineapple', kind: 'fruit', tag: 6, color: '#f4c430', color2: '#2d6a4f' },
    { name: 'Melon', kind: 'fruit', tag: 7, color: '#b5e48c', color2: '#76c893' },
    { name: 'Watermelon', kind: 'fruit', tag: 8, color: '#2d6a4f', color2: '#e63946' },
  ],
  space: [
    { name: 'Dust', kind: 'planet', tag: 0, color: '#9e9e9e', color2: '#616161' },
    { name: 'Asteroid', kind: 'planet', tag: 1, color: '#8d6e63', color2: '#5d4037' },
    { name: 'Moon', kind: 'planet', tag: 2, color: '#cfd8dc', color2: '#90a4ae' },
    { name: 'Planet', kind: 'planet', tag: 3, color: '#42a5f5', color2: '#66bb6a' },
    { name: 'Giant Planet', kind: 'planet', tag: 4, color: '#ffb74d', color2: '#e65100' },
    { name: 'Star', kind: 'planet', tag: 5, color: '#fff176', color2: '#ff9800' },
    { name: 'Galaxy', kind: 'planet', tag: 6, color: '#b388ff', color2: '#ff80ab' },
  ],
  geometry: [
    { name: 'Circle', kind: 'circle', tag: 0, color: '#4cc9f0', color2: '#3a0ca3' },
    { name: 'Triangle', kind: 'triangle', tag: 0, color: '#f72585', color2: '#7209b7' },
    { name: 'Square', kind: 'square', tag: 0, color: '#ffd60a', color2: '#ff8800' },
    { name: 'Pentagon', kind: 'pentagon', tag: 0, color: '#06d6a0', color2: '#118ab2' },
    { name: 'Hexagon', kind: 'hexagon', tag: 0, color: '#ff7b00', color2: '#c1121f' },
    { name: 'Octagon', kind: 'octagon', tag: 0, color: '#9b5de5', color2: '#3a0ca3' },
    { name: 'Crystal', kind: 'crystal', tag: 0, color: '#caf0f8', color2: '#48cae4' },
  ],
  candy: [
    { name: 'Sprinkle', kind: 'candy', tag: 0, color: '#ff99c8', color2: '#ffffff' },
    { name: 'Gumdrop', kind: 'candy', tag: 1, color: '#fcf6bd', color2: '#ff6392' },
    { name: 'Mint', kind: 'candy', tag: 2, color: '#d0f4de', color2: '#ef476f' },
    { name: 'Lollipop', kind: 'candy', tag: 3, color: '#a9def9', color2: '#ff5d8f' },
    { name: 'Donut', kind: 'ring', tag: 4, color: '#e4c1f9', color2: '#c77dff' },
    { name: 'Cupcake', kind: 'candy', tag: 5, color: '#ff8fab', color2: '#ffe5ec' },
    { name: 'Cake', kind: 'candy', tag: 6, color: '#ffc6ff', color2: '#ff5d8f' },
  ],
  gems: [
    { name: 'Quartz', kind: 'diamond', tag: 0, color: '#f1f1f1', color2: '#bdbdbd' },
    { name: 'Topaz', kind: 'diamond', tag: 1, color: '#ffc300', color2: '#ff8800' },
    { name: 'Emerald', kind: 'crystal', tag: 2, color: '#2ecc71', color2: '#145a32' },
    { name: 'Sapphire', kind: 'hexagon', tag: 3, color: '#2e86de', color2: '#0b3d91' },
    { name: 'Ruby', kind: 'octagon', tag: 4, color: '#e74c3c', color2: '#7b241c' },
    { name: 'Amethyst', kind: 'crystal', tag: 5, color: '#9b59b6', color2: '#4a235a' },
    { name: 'Diamond', kind: 'star', tag: 6, color: '#e0fbfc', color2: '#98c1d9' },
  ],
  flowers: [
    { name: 'Seed', kind: 'circle', tag: 0, color: '#a47148', color2: '#6f4518' },
    { name: 'Sprout', kind: 'circle', tag: 1, color: '#80ed99', color2: '#38a3a5' },
    { name: 'Bud', kind: 'circle', tag: 2, color: '#ffafcc', color2: '#80ed99' },
    { name: 'Daisy', kind: 'circle', tag: 3, color: '#ffffff', color2: '#ffd60a' },
    { name: 'Tulip', kind: 'circle', tag: 4, color: '#ff4d6d', color2: '#ffccd5' },
    { name: 'Sunflower', kind: 'circle', tag: 5, color: '#ffd000', color2: '#6f4518' },
    { name: 'Lotus', kind: 'circle', tag: 6, color: '#ffc8dd', color2: '#cdb4db' },
  ],
  bubbles: [
    { name: 'Droplet', kind: 'bubble', tag: 0, color: '#a2d2ff', color2: '#ffffff' },
    { name: 'Bubble', kind: 'bubble', tag: 1, color: '#bde0fe', color2: '#ffffff' },
    { name: 'Foam', kind: 'bubble', tag: 2, color: '#cdb4db', color2: '#ffffff' },
    { name: 'Orb', kind: 'bubble', tag: 3, color: '#ffc8dd', color2: '#ffffff' },
    { name: 'Globe', kind: 'bubble', tag: 4, color: '#caffbf', color2: '#ffffff' },
    { name: 'Mega Bubble', kind: 'bubble', tag: 5, color: '#fdffb6', color2: '#ffffff' },
  ],
  creatures: [
    { name: 'Blip', kind: 'emoji', tag: 0, color: '#ffd166', color2: '#073b4c' },
    { name: 'Blob', kind: 'emoji', tag: 1, color: '#06d6a0', color2: '#073b4c' },
    { name: 'Puff', kind: 'emoji', tag: 2, color: '#ef476f', color2: '#073b4c' },
    { name: 'Chomp', kind: 'emoji', tag: 3, color: '#118ab2', color2: '#ffffff' },
    { name: 'Grin', kind: 'emoji', tag: 4, color: '#9b5de5', color2: '#ffffff' },
    { name: 'Boss', kind: 'emoji', tag: 5, color: '#f15bb5', color2: '#ffffff' },
    { name: 'King', kind: 'emoji', tag: 6, color: '#fee440', color2: '#9b5de5' },
  ],
  orbs: [
    { name: 'Spark', kind: 'circle', tag: 0, color: '#00f5d4', color2: '#ffffff' },
    { name: 'Glow', kind: 'circle', tag: 1, color: '#00bbf9', color2: '#ffffff' },
    { name: 'Pulse', kind: 'circle', tag: 2, color: '#9b5de5', color2: '#ffffff' },
    { name: 'Flare', kind: 'circle', tag: 3, color: '#f15bb5', color2: '#ffffff' },
    { name: 'Nova', kind: 'circle', tag: 4, color: '#fee440', color2: '#ffffff' },
    { name: 'Core', kind: 'circle', tag: 5, color: '#ff006e', color2: '#ffffff' },
  ],
};

/** Shape progression used by Shape Evolution. */
export const SHAPE_SEQUENCES: Record<string, ObjectKind[]> = {
  polygon: ['circle', 'triangle', 'square', 'pentagon', 'hexagon', 'star', 'crystal'],
  gems: ['circle', 'diamond', 'hexagon', 'octagon', 'crystal', 'star'],
  stars: ['circle', 'pentagon', 'star', 'diamond', 'crystal'],
  organic: ['bubble', 'circle', 'fruit', 'planet', 'emoji', 'star'],
};
