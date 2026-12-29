// The places, the endings and the middle events that a ride can be made of.
// An accident can end the ride, and most of them can also happen on the way: then the rider gets through.
// To add one: describe it in NEW below and write its scene in incidents.js under the same key.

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
const OLD = {
  'truck-car': { name: 'Car hidden behind the truck', twists: ['pull'], roads: ['two'] },
  brake: { name: 'You look at the fuel, the car in front brakes', twists: ['petrol'], roads: ['two', 'wide'] },
  'wrong-lane': { name: 'A car jumps out from behind an oncoming truck', twists: ['second', 'hit'], roads: ['two'] },
  'truck-side': { name: 'The truck moves into you while you pass it', twists: ['view', 'mirror', 'fuel'], roads: ['two', 'wide'] },
  'dark-tunnel': { name: 'The tunnel lights go off', twists: ['dark'], roads: ['two'] },
  'side-road': { name: 'A car comes out of a side road', twists: ['sudden'], roads: ['two', 'wide'], land: OPEN },
  animal: { name: 'A deer jumps onto the road', twists: ['second', 'hit'], roads: ['two'], land: ['plain', 'desert'] },
  rocks: { name: 'Rocks fall from the mountain', twists: ['few', 'sudden'], roads: ['two'], land: STEEP },
  'off-hill': { name: 'Too fast, off the edge', twists: ['view', 'fast'], roads: ['two'], land: STEEP },
  race: { name: 'A race, and the other car cannot stop', twists: ['mirror'], roads: ['two'] },
  'truck-cross': { name: 'A truck crosses from the other side', twists: ['second', 'hit'], roads: ['wide'] },
  'between-trucks': { name: 'Between two trucks, and it goes wrong', twists: ['fall', 'squeeze'], roads: ['two', 'wide'] },
  train: { name: 'A race against the train', twists: ['cross', 'slip'], roads: ['two', 'wide'], land: OPEN },
  safe: { retired: true, name: 'A very close call, and home safely', twists: ['room'], roads: ['two'] },
  quiet: { retired: true, name: 'All the signs of danger, and nothing happens', twists: ['fuel', 'mirror', 'truck', 'wobble'], roads: ['two', 'wide'] },
};

const HIGH = ['himalaya', 'alps', 'snow-mountain'];
const TOWN = ['city-lights-highway', 'countryside'];
const DRY = ['clear', 'wind'];
// at: the places. weathers, times: only then. group: what it feels like; two of one group never follow each other,
// and only one change of weather fits into a ride.
const NEW = {
  boxes: { name: 'Boxes fall from a truck', group: 'load' },
  logs: { name: 'Logs roll off a truck', group: 'load', at: ['forest', 'countryside', ...HIGH] },
  downpour: { name: 'Sudden heavy rain', group: 'weather', weathers: ['wind', 'rain', 'storm'], at: ['midnight-highway', 'alps', 'forest', 'countryside'] },
  puddle: { name: 'A deep puddle', group: 'slip', weathers: ['rain', 'storm'], at: ['midnight-highway', 'forest', 'countryside'] },
  oil: { name: 'Oil on the road', group: 'slip', weathers: ['clear', 'wind', 'rain', 'storm'], at: ['midnight-highway', 'city-lights-highway', 'himalaya', 'alps', 'coast', 'forest', 'desert', 'countryside'] },
  ice: { name: 'Black ice', group: 'slip', weathers: ['snow', 'wind'], at: ['himalaya', 'snow-mountain'] },
  fog: { name: 'Sudden fog', group: 'weather', weathers: ['wind', 'rain', 'storm', 'snow'], at: ['forest', 'countryside', 'himalaya', 'alps', 'snow-mountain'] },
  sandstorm: { name: 'Sandstorm', group: 'weather', weathers: ['wind'], at: ['desert'] },
  whiteout: { name: 'Snowstorm', group: 'weather', weathers: ['snow', 'wind'], at: ['himalaya', 'snow-mountain'] },
  crosswind: { name: 'A strong gust from the side', group: 'wind', weathers: ['wind', 'storm', 'snow'], at: ['coast', 'desert', 'himalaya', 'snow-mountain'] },
  door: { name: 'The door of a parked car opens', group: 'car', at: TOWN },
  pedestrian: { name: 'Someone steps onto the road', group: 'person', at: TOWN },
  football: { name: 'A football rolls onto the road', group: 'person', notWith: ['side-road'], times: ['sunset'], weathers: DRY, at: ['countryside'] },
  herd: { name: 'Cows on the road', group: 'animal', at: ['countryside', 'forest'] },
  dog: { name: 'A dog chases the bike', twists: ['second'], group: 'animal', at: ['countryside'] },
  'fallen-tree': { name: 'A fallen tree', group: 'block', weathers: ['wind', 'rain', 'storm', 'snow'], at: ['forest', 'countryside', 'alps', 'snow-mountain'] },
  branch: { name: 'A big branch falls', group: 'block', weathers: ['wind', 'rain', 'storm'], at: ['forest', 'countryside'] },
  pothole: { name: 'A deep pothole', group: 'hole' },
  collapse: { name: 'Part of the road is gone', group: 'hole', at: ['himalaya', 'alps', 'coast'] },
  gravel: { name: 'Road works: loose gravel', group: 'slip' },
  barrier: { name: 'Road works: a barrier in the lane', group: 'block' },
  burst: { name: 'A tyre bursts', group: 'bike' },
  brakes: { name: 'The brakes fail', group: 'bike' },
  headlight: { name: 'The headlight goes out', group: 'bike', at: ['midnight-highway', 'forest'], times: ['night'] },
  'wrong-way': { name: 'A car on the wrong side', group: 'car' },
  'u-turn': { name: 'A car turns across the road', group: 'car', at: TOWN },
  'pile-up': { name: 'Crashed cars block the road', group: 'block', at: ['midnight-highway', 'city-lights-highway', 'desert'], roads: ['wide'] },
  glare: { name: 'Blinded by the low sun', group: 'light', times: ['sunset'], weathers: DRY, at: ['desert', 'coast', 'countryside'] },
  'high-beam': { name: 'Blinded by headlights', group: 'light', times: ['night'] },
  flood: { name: 'Water over the road', group: 'slip', weathers: ['rain', 'storm'], at: ['midnight-highway', 'forest', 'countryside'] },
  bridge: { name: 'A broken bridge', group: 'hole', at: ['forest', 'countryside', ...HIGH] },
  avalanche: { name: 'Avalanche', group: 'slide', weathers: ['snow', 'wind'], at: ['himalaya', 'snow-mountain'] },
  mudslide: { name: 'Mudslide', group: 'slide', weathers: ['rain', 'storm'], at: ['alps', 'forest'] },
  wave: { name: 'A big wave hits the road', group: 'slip', weathers: ['wind'], at: ['coast'] },
  crossing: { name: 'The railway barrier closes', group: 'train', notWith: ['side-road', 'train'], at: ['countryside'] },
  manhole: { name: 'A loose manhole cover', group: 'hole', at: ['city-lights-highway'] },
  'speed-bump': { name: 'A speed breaker nobody marked', group: 'hole', at: ['countryside'] },
  reversing: { name: 'A van backs onto the road', group: 'car', notWith: ['side-road'], at: ['countryside'] },
};
export const INCIDENTS = NEW;
export const ENDINGS = { ...OLD, ...Object.fromEntries(Object.entries(NEW).map(([k, v]) => [k, { twists: ['crash'], roads: ['two', 'wide'], ...v }])) };
/** How the last accident ends: 5 of 100 riders get through. */
export const AVOIDED = 0.05;
/** Dangerous moments on the way: how often a video has 0, 1, 2 or 3 of them, in percent. The rider always gets through them. */
export const INCIDENT_CHANCE = [35, 40, 20, 5];
export const MOST_INCIDENTS = INCIDENT_CHANCE.length - 1;
/** A quiet ride may have one loud moment that is not dangerous (`wild` below); so often, 0 to 1. */
export const WILD_CHANCE = 0.25;

// scare: a false alarm. It looks like a bad ending, and then nothing happens. The bad ending may still come later.
// wild: loud and fast, not dangerous. At most one in a ride, and not in every ride. land: the event needs this kind of land.
const MOMENTS = {
  sprint: { name: 'You lean forward and go really fast', roads: ['two', 'wide'], wild: true },
  'speed-check': { name: 'Speed display beside the road', roads: ['two', 'wide'] },
  'truck-gap': { name: 'Between two trucks at full speed', roads: ['two', 'wide'], notWith: ['between-trucks'], scare: true, like: 'between-trucks', group: 'truck' },
  'speed-bike': { name: 'A racing bike shoots past', roads: ['two', 'wide'], wild: true },
  racers: { name: 'Classic race cars overtake you', roads: ['two', 'wide'], notWith: ['race'], wild: true },
  stunt: { name: 'Off the road for a jump', roads: ['two', 'wide'], notWith: ['train'], land: OPEN, wild: true },
  oncoming: { name: 'Somebody comes towards you and greets', roads: ['two'] },
  bikers: { name: 'A group of bikers overtakes, the last one greets', roads: ['two', 'wide'], weathers: ['clear', 'wind'], at: ['himalaya', 'alps', 'coast', 'desert', 'countryside', 'city-lights-highway'] },
  tractor: { name: 'You follow a tractor until it turns into a field', roads: ['two'], at: ['countryside', 'forest'], notWith: ['side-road', 'reversing', 'crossing', 'train'] },
  overtake: { name: 'You overtake a slow vehicle', roads: ['two', 'wide'] },
  tunnel: { name: 'Tunnel', roads: ['two'], notWith: ['dark-tunnel', 'train'] },
  fuel: { name: 'Look at the fuel', roads: ['two', 'wide'], scare: true, like: 'brake', group: 'eyes' },
  'deer-pass': { name: 'A deer near the road', roads: ['two'], land: OPEN, scare: true, like: 'animal', group: 'animal' },
  'small-stones': { name: 'Small stones fall, no big one', roads: ['two'], land: STEEP, scare: true, like: 'rocks', group: 'slide' },
  'truck-drift': { name: 'A truck comes close beside you', roads: ['two', 'wide'], scare: true, like: 'truck-side', group: 'truck' },
  tailgate: { name: 'A car fills the mirror, then goes around', roads: ['two', 'wide'], scare: true, like: 'race', group: 'car' },
  'head-on': { name: 'A car in your lane gets back in time', roads: ['two'], scare: true, like: 'wrong-way', group: 'car' },
  wobble: { name: 'The bars shake at full speed', roads: ['two', 'wide'], scare: true, like: 'burst', group: 'bike' },
  'near-miss': { name: 'Car in front brakes, you just stop', roads: ['two', 'wide'], notWith: ['brake'], scare: true, like: 'brake', group: 'car' },
  overtaken: { name: 'A fast car overtakes you', roads: ['two', 'wide'], notWith: ['race'] },
  'big-truck': { name: 'Big truck passes close, wind hits you', roads: ['two'], notWith: ['wrong-lane'] },
  view: { name: 'You look at the land beside the road', roads: ['two', 'wide'] },
  bumpy: { name: 'Broken road', roads: ['two', 'wide'] },
};

// scare marks the incidents. Everything else is an ordinary moment of the ride.
export const EVENTS = { ...MOMENTS, ...Object.fromEntries(Object.entries(NEW).map(([k, v]) => [k, { roads: ['two', 'wide'], ...v, scare: true, like: k }])) };

export const TIMES = { day: 'Day', sunset: 'Sunset', night: 'Night' };
export const WEATHERS = { clear: 'Clear', wind: 'Windy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow' };

export const fits = (ending, place) => {
  const e = ENDINGS[ending];
  const p = PLACES[place];
  return p.roads.some((r) => e.roads.includes(r)) && (!e.land || e.land.includes(p.land)) && (!e.at || e.at.includes(place)) && timesOf(e, p).length > 0 && weathersOf(e, p).length > 0;
};
/** The times and weathers of a place in which this accident can happen. */
export const timesOf = (e, p) => p.times.filter((q) => !e.times || e.times.includes(q));
export const weathersOf = (e, p) => p.weathers.filter((q) => !e.weathers || e.weathers.includes(q));
export const PAIRS = Object.keys(ENDINGS).filter((e) => !ENDINGS[e].retired).flatMap((e) => Object.keys(PLACES).filter((p) => fits(e, p)).map((p) => `${e}|${p}`));
