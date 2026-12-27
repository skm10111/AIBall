// The places, the endings and the middle events that a ride can be made of.
// To add an ending: describe it here and write its scene in story.js under the same key.

export const PLACES = {
  'midnight-highway': { name: 'Midnight highway', roads: ['wide'], times: ['night'], weathers: ['rain', 'storm'], cruise: 94, curve: 0.55, hill: 0.6, rough: 0.4, land: 'plain', trees: 'broad' },
  'city-lights-highway': { name: 'Night highway, far city lights', roads: ['wide'], times: ['night'], weathers: ['clear', 'wind'], cruise: 98, curve: 0.45, hill: 0.4, rough: 0.2, land: 'desert', trees: 'palm', lamps: true, skyline: true },
  himalaya: { name: 'Himalayan mountain road', roads: ['two'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'snow'], cruise: 66, curve: 1.25, hill: 1.5, rough: 1.5, land: 'cliff', trees: 'few', flags: true },
  alps: { name: 'Green Alpine road', roads: ['two'], times: ['day', 'sunset'], weathers: ['clear', 'rain'], cruise: 74, curve: 1.15, hill: 1.3, rough: 0.35, land: 'cliff', trees: 'pine', houses: true },
  coast: { name: 'Coastal road', roads: ['two'], times: ['sunset', 'day'], weathers: ['clear', 'wind'], cruise: 82, curve: 1.05, hill: 0.9, rough: 0.5, land: 'coast', trees: 'palm' },
  forest: { name: 'Dense forest', roads: ['two'], times: ['day', 'night'], weathers: ['rain', 'storm'], cruise: 76, curve: 1, hill: 1, rough: 0.8, land: 'plain', trees: 'dense' },
  desert: { name: 'Desert highway', roads: ['two', 'wide'], times: ['sunset', 'day'], weathers: ['clear', 'wind'], cruise: 94, curve: 0.6, hill: 1, rough: 0.7, land: 'desert', trees: 'cactus' },
  'snow-mountain': { name: 'Snow mountain road', roads: ['two'], times: ['day', 'sunset', 'night'], weathers: ['snow', 'wind'], cruise: 62, curve: 1.1, hill: 1.3, rough: 0.8, land: 'cliff', trees: 'pine', snow: true },
  countryside: { name: 'Countryside road', roads: ['two'], times: ['night', 'sunset'], weathers: ['storm', 'clear', 'wind'], cruise: 84, curve: 0.9, hill: 1.1, rough: 0.9, land: 'plain', trees: 'broad', houses: true },
};

const OPEN = ['plain', 'desert'];
const STEEP = ['cliff', 'coast'];
// twists: the versions of an ending. They take turns, so the same ending is different the next time.
export const ENDINGS = {
  'truck-car': { name: 'Car hidden behind the truck', twists: ['pull'], roads: ['two'] },
  brake: { name: 'You look at the fuel, the car in front brakes', twists: ['petrol', 'survive'], roads: ['two', 'wide'] },
  'wrong-lane': { name: 'A car jumps out from behind an oncoming truck', twists: ['second', 'hit', 'survive'], roads: ['two'] },
  'truck-side': { name: 'The truck moves into you while you pass it', twists: ['view', 'mirror', 'fuel', 'survive'], roads: ['two', 'wide'] },
  'dark-tunnel': { name: 'The tunnel lights go off', twists: ['dark'], roads: ['two'] },
  'side-road': { name: 'A car comes out of a side road', twists: ['sudden'], roads: ['two', 'wide'], land: OPEN },
  animal: { name: 'A deer jumps onto the road', twists: ['second', 'hit', 'survive'], roads: ['two'], land: ['plain', 'desert'] },
  rocks: { name: 'Rocks fall from the mountain', twists: ['few', 'sudden', 'survive'], roads: ['two'], land: STEEP },
  'off-hill': { name: 'Too fast, off the edge', twists: ['view', 'fast'], roads: ['two'], land: STEEP },
  race: { name: 'A race, and the other car cannot stop', twists: ['mirror'], roads: ['two'] },
  'truck-cross': { name: 'A truck crosses from the other side', twists: ['second', 'hit', 'survive'], roads: ['wide'] },
  'between-trucks': { name: 'Between two trucks, and it goes wrong', twists: ['fall', 'squeeze'], roads: ['two', 'wide'] },
  train: { name: 'A race against the train', twists: ['cross', 'slip'], roads: ['two', 'wide'], land: OPEN },
  safe: { name: 'A very close call, and home safely', twists: ['room'], roads: ['two'] },
  quiet: { name: 'All the signs of danger, and nothing happens', twists: ['fuel', 'mirror', 'truck', 'wobble'], roads: ['two', 'wide'] },
};

// scare: a false alarm. It looks like a bad ending, and then nothing happens. The bad ending may still come later.
// wild: every ride gets at least one of these. land: the event needs this kind of land.
export const EVENTS = {
  sprint: { name: 'You lean forward and go really fast', roads: ['two', 'wide'], wild: true },
  'speed-check': { name: 'Speed display beside the road', roads: ['two', 'wide'], wild: true },
  'truck-gap': { name: 'Between two trucks at full speed', roads: ['two', 'wide'], notWith: ['between-trucks'], wild: true },
  'speed-bike': { name: 'A racing bike shoots past', roads: ['two', 'wide'], wild: true },
  racers: { name: 'Classic race cars overtake you', roads: ['two', 'wide'], notWith: ['race'], wild: true },
  stunt: { name: 'Off the road for a jump', roads: ['two', 'wide'], notWith: ['train'], land: OPEN, wild: true },
  oncoming: { name: 'Car passes with its horn', roads: ['two'] },
  overtake: { name: 'You overtake a slow vehicle', roads: ['two', 'wide'] },
  tunnel: { name: 'Tunnel', roads: ['two'], notWith: ['dark-tunnel', 'train'] },
  fuel: { name: 'Look at the fuel', roads: ['two', 'wide'], scare: true },
  'deer-pass': { name: 'A deer near the road', roads: ['two'], land: OPEN, scare: true },
  'small-stones': { name: 'Small stones fall, no big one', roads: ['two'], land: STEEP, scare: true },
  'truck-drift': { name: 'A truck comes close beside you', roads: ['two', 'wide'], scare: true },
  tailgate: { name: 'A car fills the mirror, then goes around', roads: ['two', 'wide'], scare: true },
  'head-on': { name: 'A car in your lane gets back in time', roads: ['two'], scare: true },
  wobble: { name: 'The bars shake at full speed', roads: ['two', 'wide'], scare: true },
  'near-miss': { name: 'Car in front brakes, you just stop', roads: ['two', 'wide'], notWith: ['brake'] },
  overtaken: { name: 'A fast car overtakes you', roads: ['two', 'wide'], notWith: ['race'] },
  'big-truck': { name: 'Big truck passes close, wind hits you', roads: ['two'], notWith: ['wrong-lane'] },
  view: { name: 'You look at the land beside the road', roads: ['two', 'wide'] },
  bumpy: { name: 'Broken road', roads: ['two', 'wide'] },
};

export const TIMES = { day: 'Day', sunset: 'Sunset', night: 'Night' };
export const WEATHERS = { clear: 'Clear', wind: 'Windy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow' };

export const fits = (ending, place) => {
  const e = ENDINGS[ending];
  const p = PLACES[place];
  return p.roads.some((r) => e.roads.includes(r)) && (!e.land || e.land.includes(p.land));
};
export const PAIRS = Object.keys(ENDINGS).flatMap((e) => Object.keys(PLACES).filter((p) => fits(e, p)).map((p) => `${e}|${p}`));
