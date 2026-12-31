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
  // taken out: the viewer could not understand what happened. The names stay for the list of finished videos
  burst: { retired: true, name: 'A tyre bursts', twists: ['crash'], roads: ['two', 'wide'] },
  brakes: { retired: true, name: 'The brakes fail', twists: ['crash'], roads: ['two', 'wide'] },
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
  // big: a road that changes the whole ride. At most one in a video. first: before everything else. often: so much better is its chance
  interchange: { name: 'Over the highway, round the loop and onto it', roads: ['wide'], land: OPEN, notWith: ['train', 'side-road'], big: true, first: true, often: 8 },
  fork: { name: 'The road splits, you take one arm', roads: ['two'], land: OPEN, notWith: ['train', 'side-road'], big: true, often: 3 },
  overbridge: { name: 'Another road goes over yours', roads: ['two', 'wide'], land: OPEN, notWith: ['train', 'side-road'], big: true, often: 1.5 },
  hairpins: { name: 'Two hairpins on a mountainside', roads: ['two'], at: HIGH, big: true, first: true, often: 5 },
  viaduct: { name: 'A long bridge over a valley', roads: ['two'], land: STEEP, notWith: ['bridge', 'collapse'], big: true, often: 3 },
  avenue: { name: 'Old trees close over the road', roads: ['two'], at: ['countryside', 'forest'], notWith: ['side-road'], often: 3.5 },
  tunnel: { name: 'Tunnel', roads: ['two'], notWith: ['dark-tunnel', 'train'] },
  fuel: { name: 'Look at the fuel', roads: ['two', 'wide'], scare: true, like: 'brake', group: 'eyes' },
  'deer-pass': { name: 'A deer near the road', roads: ['two'], land: OPEN, scare: true, like: 'animal', group: 'animal' },
  'small-stones': { name: 'Small stones fall, no big one', roads: ['two'], land: STEEP, scare: true, like: 'rocks', group: 'slide' },
  'truck-drift': { name: 'A truck comes close beside you', roads: ['two', 'wide'], scare: true, like: 'truck-side', group: 'truck' },
  tailgate: { name: 'A car fills the mirror, then goes around', roads: ['two', 'wide'], scare: true, like: 'race', group: 'car' },
  'head-on': { name: 'A car in your lane gets back in time', roads: ['two'], scare: true, like: 'wrong-way', group: 'car' },
  wobble: { name: 'The bars shake at full speed', roads: ['two', 'wide'], scare: true, group: 'bike' },
  'near-miss': { name: 'Car in front brakes, you just stop', roads: ['two', 'wide'], notWith: ['brake'], scare: true, like: 'brake', group: 'car' },
  overtaken: { name: 'A fast car overtakes you', roads: ['two', 'wide'], notWith: ['race'] },
  'big-truck': { name: 'Big truck passes close, wind hits you', roads: ['two'], notWith: ['wrong-lane'] },
  view: { name: 'You look at the land beside the road', roads: ['two', 'wide'] },
  bumpy: { name: 'Broken road', roads: ['two', 'wide'] },
};

/**
 * Funny moments, at most one in a video. They take turns: none comes back before all the others were shown, and every round has a new order.
 * chance: when it is the turn of this one, so many of 100 videos show it. from: where the idea comes from. See `nextJoke` in planner.js.
 */
export const FUNNY = {
  cyclist: { name: 'A cyclist overtakes you at 80 km/h, and you cannot catch up', chance: 40, from: 'https://www.autoevolution.com/news/mad-cyclist-overtakes-motorcycles-on-mountain-road-110873.html', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  'cow-car': { name: 'A cow sits in an open car and looks at you', chance: 40, from: 'https://www.cbsnews.com/amp/texas/news/howdy-doody-bull-nebraska-lee-meyer', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  sofa: { name: 'Somebody reads the newspaper on a driving sofa', chance: 40, from: 'https://www.thedrive.com/news/28311/watch-this-couch-drive-down-the-highway', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  bathtub: { name: 'Somebody has a bath in a driving bathtub, and the bubbles fly into your face', chance: 40, from: 'https://www.popsci.com/article/cars/drivable-hot-tub-gives-new-meaning-term-carpool/', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  scarecrow: { name: 'A scarecrow waves when you look a second time', chance: 40, from: 'https://www.upi.com/Odd_News/2019/07/17/British-farmer-deters-speeders-with-dummy-scare-cop/8091563390835/', roads: ['two'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'rain'] },
  hay: { name: 'A tiny three-wheeler carries a mountain of hay, and its front wheel leaves the road', chance: 40, from: 'https://carnewschina.com/2012/10/15/a-slightly-overloaded-motorized-tricycle-in-china', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  goat: { name: 'A goat stands on a small truck and eats the cabbages, and the driver knows nothing', chance: 40, from: 'https://www.advnture.com/news/goats-on-a-subaru', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  runner: { name: 'Somebody jogs beside you at 80 km/h, offers you water, and finds you too slow', chance: 40, roads: ['two'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  'bus-stop': { name: 'Sheep wait at a bus stop, and you are not the bus', chance: 40, from: 'https://www.smallholder.co.uk/news/23278358.sheep-grazing-free-bream-lydney-look-like-waiting-bus/', roads: ['two'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'rain', 'snow'] },
  snowman: { name: 'A snowman in the sun wants a lift, and gets one in the next car', chance: 40, from: 'https://www.bangordailynews.com/2012/01/13/news/snowman-tries-to-hitch-a-ride-on-route-1/', roads: ['two'], at: ['alps', 'coast', 'desert', 'countryside'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  rowboat: { name: 'Somebody rows a boat along the road, looks at you, and rows away from you', chance: 40, from: 'https://ashrita.com/?p=177', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'rain'] },
  piano: { name: 'Somebody plays a grand piano on a small truck, and you nod with the beat', chance: 40, from: 'https://www.audacy.com/jackontheweb/latest/man-plays-piano-in-the-back-of-a-pickup-while-riding-down-75', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind'] },
  ducks: { name: 'A row of ducks crosses, and all of them stare at you', chance: 40, from: 'https://www.bangordailynews.com/2019/08/07/news/watch-as-45-ducks-cross-a-busy-maine-road/', roads: ['two'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'rain'], notWith: ['animal', 'herd', 'dog'] },
};

/**
 * How a video begins. The bike already rides, and the words "Can you guess how it ends?" are a part of the world. The scenes are in intros.js.
 * None comes back before all the others that fit were shown (`nextIntro` in planner.js).
 */
export const INTROS = {
  'truck-tv': { name: 'A truck opens, and an old television asks', roads: ['two', 'wide'] },
  billboard: { name: 'The wind tears the cloth from a big board', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: DRY },
  leaflets: { name: 'A leaflet sticks to your visor', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'rain'] },
  'hungry-goat': { name: 'A goat eats the sign', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: DRY },
  jacket: { name: 'The words are on the back of a biker', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: DRY },
  'old-bus': { name: 'Passengers hold the words in the window of an old bus', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['clear', 'wind', 'rain'] },
  plane: { name: 'A small plane pulls a banner over the road', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: DRY },
  scarecrow: { name: 'A scarecrow holds the sign and looks after you', roads: ['two'], times: ['day', 'sunset'], weathers: DRY },
  'road-lights': { name: 'Orange lamps on a trailer write the words', roads: ['two', 'wide'], times: ['night'] },
  drones: { name: 'Lights in the sky form the words', roads: ['two', 'wide'], times: ['night'], weathers: DRY },
  'foggy-visor': { name: 'The words are on your foggy visor, and the hand wipes them away', roads: ['two', 'wide'], weathers: ['rain', 'storm', 'snow'] },
  'snowy-van': { name: 'The words are in the snow on a van, and its wiper takes them away', roads: ['two', 'wide'], times: ['day', 'sunset'], weathers: ['snow'] },
  mirror: { name: 'Backwards words on a truck, and the mirror turns them round', roads: ['two', 'wide'], times: ['day', 'sunset'] },
};
/** The intros that fit a ride: { place, road, time, weather }. */
export const introsFor = (q) => Object.keys(INTROS).filter((k) => {
  const e = INTROS[k];
  return e.roads.includes(q.road) && (!e.at || e.at.includes(q.place)) && (!e.land || e.land.includes(PLACES[q.place].land)) && (!e.times || e.times.includes(q.time)) && (!e.weathers || e.weathers.includes(q.weather));
});

// scare marks the incidents. Everything else is an ordinary moment of the ride.
export const EVENTS = { ...MOMENTS, ...Object.fromEntries(Object.entries(FUNNY).map(([k, v]) => [k, { ...v, funny: true }])), ...Object.fromEntries(Object.entries(NEW).map(([k, v]) => [k, { roads: ['two', 'wide'], ...v, scare: true, like: k }])) };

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
