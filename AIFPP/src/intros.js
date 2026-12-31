// The intros: how a video begins (INTROS in places.js). The bike already rides, something strange is close, and the words
// "Can you guess how it ends?" are a part of the world. Everything here happens before second RIDING, so the ride after it is not touched.
// Each scene gets nothing and returns nothing. To add one: a line in INTROS, a function here with the same name, a model in intro-models.js.

/** The words, in lines. The models draw them. */
export const WORDS = ['CAN YOU', 'GUESS HOW', 'IT ENDS?'];

export function makeIntroScenes({ ride, c, wide, place, LANE, at, head, cue, blink, add, curve, greet, lookAway, shoulder, rnd, pick }) {
  const wear = Math.floor(rnd() * 3);
  const eye = (t) => ({ x: ride.bikeX(t), s: ride.bikeS(t) });
  /** A gap in front of the bike at every second, exactly as in the list. */
  const near = (list) => (r) => {
    const gap = curve(list);
    return (t) => r.bikeS(t) + gap(t);
  };
  /** The first look. Later ones follow with `head`. */
  const first = (look, list) => head(0, [[0, look], ...list], look);
  const ROAD = { yaw: 0, pitch: -0.17, zoom: 1 };
  const actor = (kind, spec) => add(kind, { eye, wear, ...spec });
  /** Our headlight is low while something stands right in front of it. */
  const dim = (to) => (ride.dimmed = curve([[0, 1], [to, 1], [to + 2, 0]]));
  /** Around a slow vehicle and back; `from` is when we begin to move over. */
  const pass = (from, slow) => {
    at('speed', 0, [[0, c * slow], [from, c * slow], [from + 2.2, c * slow + 26], [from + 3.4, c * slow + 26]]);
    at('x', from, [[0.1, LANE], [1.5, -1.75], [2.7, -1.75], [4.1, LANE]]);
    blink(from - 0.4, from + 1.3);
  };
  /** Something small after the words, where the road allows it: a biker comes towards us and greets. */
  const friend = (m) => {
    if (wide || ride.wet) return;
    actor('biker', { dir: -1, color: pick([0x6e1512, 0x14202e, 0x2c4a34, 0xc9b98e]), outfit: wear, helmet: pick([0xe8e2d0, 0xa8281c, 0xd8a020]), greet: [m - 1.35, m + 0.6], look: -1, s: (r) => (t) => r.bikeS(m) + (m - t) * 9, x: () => -1.5, on: [0, m + 3] });
    greet(m - 1.1, m + 0.8);
    cue('flyby', m, { speed: 9 + c / 3.6, rate: 1.25, gain: -2 });
  };

  return {
    // the rolling door is half open. An old television stands in the truck and asks; then the door falls
    'truck-tv'() {
      dim(3.6);
      actor('truck', { load: 'tv', s: near([[0, 5.9], [2.8, 6.2], [4, 9], [6, 26], [8, 52], [12, 125]]), x: () => LANE + 0.05, open: curve([[0, 0.62], [0.55, 1], [2.75, 1], [3, 0], [9, 0]]), on: [-1, 12] });
      first({ yaw: 0, pitch: 0.03, zoom: 1.5 }, [[0.05, { yaw: 0, pitch: 0.05, zoom: 1.85 }, true], [3, ROAD]]);
      cue('voice-1', 0.35);
      cue('voice-2', 1.15);
      cue('clank', 2.95);
      cue('truck-near', 0, { length: 4.4, gain: -3 });
      friend(6.6);
    },
    // over the road. The wind tears the cloth away; then one chain breaks, and the board hangs crooked
    billboard() {
      const [m, v] = [3.35, Math.min(c, 62)];
      at('speed', 0, [[0, v], [m, v], [m + 3, c]]);
      actor('gantry', { parked: true, s: (r) => () => r.bikeS(m), x: () => 0, off: 0.05, snap: 2.05, on: [-1, m + 5] });
      // the nearer, the less the eyes have to do: the board stays equally large
      const high = 4.75;
      const looks = [0, 0.5, 1, 1.5, 1.9].map((t) => {
        const d = ((m - t) * v) / 3.6;
        const zoom = Math.max(1.25, d / 10.8);
        return { t, yaw: Math.atan((LANE - 0) / d), pitch: Math.atan(high / d) - 0.1 / zoom, zoom };
      });
      for (const n of ['yaw', 'pitch', 'zoom']) at(n, 0, [...looks.map((q) => [q.t, q[n]]), [2.75, ROAD[n]]]);
      ride.straights.push([0, 5]);
      cue('gust', 0, { length: 2.4, gain: 3 });
      cue('clank', 2.1, { gain: -3 });
      friend(6.8);
    },
    // a biker throws leaflets. One sticks to our visor, and the palm takes it away
    leaflets() {
      actor('biker', { color: 0xa8281c, outfit: 1, helmet: 0xd8a020, papers: true, greet: [-0.8, 1.6], s: near([[0, 5], [1, 5.3], [2.4, 9], [4, 24], [6, 55], [8, 92]]), x: curve([[0, LANE - 0.55], [2.5, LANE - 0.2]]), on: [-1, 8] });
      ride.paper = { slap: 0.42, wipe: 2.05 };
      ride.wipeAt = ride.paper.wipe;
      first(ROAD, [[2.6, ROAD]]);
      cue('flyby', 1.3, { speed: 5, rate: 1.35, gain: -3 });
      cue('paper', 0.42);
      cue('gust', 0, { length: 1.6 });
      friend(6.7);
    },
    // a goat looks over a cardboard sign at us, and then eats it
    'hungry-goat'() {
      pass(4, 0.62);
      actor('goattruck', { sign: { eaten: curve([[1.35, 0], [1.5, 1], [2.05, 1], [2.2, 2], [2.75, 2], [2.9, 3], [3.4, 3], [3.55, 4], [9, 4]]) }, s: near([[0, 6.9], [2.6, 6.5], [4.4, 5.7], [5.7, 1.6], [6.6, -5.5], [7.6, -14], [9.5, -36]]), x: () => LANE + 0.1,
        look: curve([[0, 1], [1.1, 1], [1.4, 0.45], [1.75, 0.75], [2.1, 0.42], [2.45, 0.75], [2.8, 0.4], [3.15, 0.75], [3.45, 0.4], [4, 1], [6, 1]]), wave: curve([[5, 0], [5.4, 1], [6.8, 1], [7.2, 0]]), on: [-1, 10] });
      first({ yaw: 0, pitch: -0.03, zoom: 1.75 }, [[0.1, { yaw: 0, pitch: -0.02, zoom: 2 }, true], [3.9, ROAD], [5.1, { yaw: -0.5, pitch: -0.1, zoom: 1 }], [6.3, ROAD]]);
      cue('bleat', 0.12);
      cue('paper', 1.45, { gain: -6 });
      cue('paper', 2.15, { gain: -6 });
      cue('paper', 2.85, { gain: -6 });
      cue('toot', 5.5);
    },
    // the words are on the back of a biker, who looks back, greets and leaves
    jacket() {
      actor('biker', { color: 0x14202e, outfit: 1, helmet: 0xe8e2d0, patch: true, greet: [2.5, 3.9], look: -1, s: near([[0, 3.55], [2.2, 3.65], [3.6, 4.6], [5, 15], [6.5, 37], [8, 63], [10, 100]]), x: curve([[0, LANE], [3, LANE - 0.2]]), on: [-1, 9] });
      first({ yaw: 0, pitch: -0.1, zoom: 2.8 }, [[0.1, { yaw: 0, pitch: -0.09, zoom: 3.25 }, true], [2.3, { yaw: 0, pitch: -0.12, zoom: 1.6 }], [4, ROAD]]);
      cue('flyby', 3.7, { speed: 4, rate: 1.4, gain: -2 });
      cue('beep', 3.2, { gain: -7 });
    },
    // the passengers of an old bus hold the words in the back window, and wave while we pass
    'old-bus'() {
      dim(4.6);
      pass(3.7, 0.66);
      actor('bus', { wave: curve([[2.5, 0], [2.9, 1], [7, 1], [7.4, 0]]), s: near([[0, 9.8], [2.6, 9.6], [4.2, 9], [5.5, 4], [6.6, -7], [7.6, -19], [9.5, -44]]), x: () => LANE + 0.12, on: [-1, 10] });
      first({ yaw: 0, pitch: 0.03, zoom: 1.7 }, [[0.05, { yaw: 0, pitch: 0.055, zoom: 2.1 }, true], [2.6, ROAD]]);
      cue('truck-near', 0, { length: 5, gain: -5 });
      cue('horn-pass', 5.6, { gain: -5 });
    },
    // low in front of us a small plane pulls the words over the road
    plane() {
      const [far, high, slow] = [92, 25, 10];
      const x = (t) => 8 + slow * t; // the middle of the banner is 19 m behind the plane
      const s0 = 0;
      actor('plane', { crossing: true, s: (r) => () => r.bikeS(s0) + far, x, y: (t) => high + 0.5 * Math.sin(t * 1.3) + 0.35 * Math.max(0, t - 2.4) ** 2, swing: () => -Math.PI / 2, on: [-1, 3.6 + (c < 70 ? 0.5 : 0)] });
      at('speed', 0, [[0, c * 0.6], [2.6, c * 0.6], [5.4, c]]);
      const v = (c * 0.6) / 3.6;
      // the eyes follow the middle of the banner
      const looks = [0, 0.5, 1, 1.5, 2, 2.4].map((t) => {
        const d = far - v * t;
        return { t, yaw: Math.atan((LANE - (x(t) - 16.5)) / d), pitch: Math.atan((high - 1.5) / d) - 0.05, zoom: 2.35 - 0.15 * t };
      });
      for (const n of ['yaw', 'pitch', 'zoom']) at(n, 0, [...looks.map((q) => [q.t, q[n]]), [3.3, ROAD[n]]]);
      ride.straights.push([0, 6]);
      cue('propeller', 0, { length: 4.6 });
      friend(6.8);
    },
    // it stands at the road with a sign. In the mirror it has turned round and looks after us
    scarecrow() {
      const left = ['cliff', 'coast'].includes(place.land);
      const [x, way, v] = [left ? -5.3 : 5.4, left ? 1 : -1, 27];
      const m = 2.75;
      at('speed', 0, [[0, v], [3.8, v], [6.8, c]]);
      if (left) ride.open.push({ at: m, off: 0, half: 4, left: true, ground: false });
      else ride.space.push(m);
      ride.straights.push([0, 7]);
      ride.level.push([0, 7]);
      actor('scarecrow', { parked: true, sign: true, s: (r) => () => r.bikeS(m), x: () => x, y: () => shoulder(x), arm: -way, swing: () => Math.PI + way * 0.12, wave: curve([[2.6, 0], [3, 1], [9, 1]]), off: 2.2, on: [-1, m + 9] });
      const looks = [0, 0.5, 1, 1.5, 1.9].map((t) => {
        const d = ((m - t) * v) / 3.6;
        const zoom = Math.max(1.1, d / 3.3);
        return { t, yaw: Math.atan((LANE - x) / d), pitch: -Math.atan(0.25 / d) - 0.02 / zoom, zoom };
      });
      for (const n of ['yaw', 'pitch', 'zoom']) at(n, 0, [...looks.map((q) => [q.t, q[n]]), [2.5, ROAD[n]]]);
      lookAway(5, 1.5, 'mirror', -way);
      cue('caw', 0.2);
      cue('caw', 2.25);
      cue('caw', 4.1, { gain: -4 });
    },
    // orange lamps on a slow trailer: first an arrow, then the words
    'road-lights'() {
      dim(4.4);
      pass(3.6, 0.62);
      actor('signtrailer', { words: 0.42, dark: 5.6, s: near([[0, 6.6], [2.6, 6.8], [4.1, 6], [5.4, 1.4], [6.4, -8], [7.6, -20], [9.5, -34]]), x: () => LANE + 0.1, on: [-1, 10] });
      first({ yaw: 0, pitch: 0.05, zoom: 1.5 }, [[0.05, { yaw: 0, pitch: 0.06, zoom: 1.95 }, true], [2.5, ROAD]]);
      cue('radar-green', 0.42);
      cue('van-pass', 2.2, { gain: -5 });
    },
    // small drones make the words over the road, and then fly apart like stars
    drones() {
      actor('drones', { parked: true, apart: 2.35, s: (r) => (t) => r.bikeS(t) + 84, x: () => LANE, y: () => 24, on: [-1, 5.6] });
      first({ yaw: 0.02, pitch: 0.16, zoom: 1.55 }, [[0.05, { yaw: 0.02, pitch: 0.17, zoom: 1.68 }, true], [3.3, ROAD]]);
      ride.straights.push([0, 6]);
      cue('drones', 0, { length: 4.4 });
      friend(7);
    },
    // somebody wrote on the visor. The palm wipes it away, and there is the road
    'foggy-visor'() {
      ride.foggy = { wipe: 1.95 };
      ride.wipeAt = 1.95;
      first(ROAD, [[2.6, ROAD]]);
      ride.straights.push([0, 6]);
    },
    // a van under fresh snow, and words in it. Its wiper takes them away
    'snowy-van'() {
      dim(4.2);
      actor('van', { color: pick([0x8c2f22, 0x2f5a6e, 0x3f5b3a]), snow: { wipe: 2.05 }, s: near([[0, 7.6], [2.8, 7.9], [4.2, 11], [6, 28], [8, 58], [11, 125]]), x: () => LANE + 0.08, on: [-1, 11] });
      first({ yaw: 0, pitch: -0.06, zoom: 1.75 }, [[0.05, { yaw: 0, pitch: -0.04, zoom: 2.15 }, true], [3.5, ROAD]]);
      for (const u of [2.05, 2.65]) cue('wipe', u, { length: 0.5 });
      cue('car-pass', 1.2, { gain: -9 });
    },
    // backwards words on a truck behind us; the mirror turns them round
    mirror() {
      actor('truck', { front: true, unlit: true, s: near([[0, -17.4], [2.4, -17.6], [4, -23], [6, -48], [8, -90]]), x: () => LANE + 0.55, on: [-1, 8] });
      const look = { yaw: -0.443, pitch: -0.2, zoom: 6.6 };
      first(look, [[0.05, { ...look, zoom: 7.4 }, true], [2.35, ROAD], [3.9, { yaw: 0.16, pitch: -0.17, zoom: 1 }], [4.7, ROAD]]);
      cue('horn-pass', 0.15, { gain: -4 });
      cue('truck-near', 0, { length: 4, gain: -5 });
      friend(6.8);
    },
  };
}
