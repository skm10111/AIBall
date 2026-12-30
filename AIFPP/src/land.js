// The shape of the ground for every kind of land. No drawing here.
import { fbm, smooth } from './kit.js';
import { WALL, shoulder } from './story.js';

/** Returns land(x, s): height of the ground at the world position x, at distance s along the road. */
export function makeLand(ride) {
  const { roadX, roadY, tunnel, sideRoad, wide, place } = ride;
  const kind = place.land;
  const inTunnel = (s) => !!tunnel && s > tunnel.from && s < tunnel.to;
  let low = Infinity;
  for (let s = 0; s < ride.length + 300; s += 10) low = Math.min(low, roadY(s));
  const sea = low - 11;

  const base = (x, s, side) => {
    // on the wide road the other carriageway is flat ground too
    const d = wide && side < 0 ? Math.max(Math.min(-side, 5), -side - 11) : Math.abs(side);
    const y = roadY(s) - 0.14;
    const far = Math.max(0, d - 130) * 0.16 * fbm(x * 0.006, -s * 0.006 + 4);
    if (kind === 'plain') return y + Math.min(1, Math.max(0, (d - 7) / 60)) * (fbm(x * 0.018 + 9, -s * 0.018) * 30 - 8) + far;
    if (kind === 'desert') return y + Math.min(1, Math.max(0, (d - 7) / 40)) * (fbm(x * 0.012 + 3, -s * 0.012) * 17 - 7) + far * 0.5;
    const edge = 7.6 + 2.4 * fbm(s * 0.05 + 7, 2);
    const out = Math.max(0, d - edge);
    const rough = Math.min(1, out / 8);
    if (side < 0) {
      const top = kind === 'cliff' ? 95 : 42;
      const rise = kind === 'cliff' ? 1.05 : 0.7;
      return y + top * (1 - Math.exp((-out * rise) / top)) * (0.55 + 0.85 * fbm(x * 0.02, -s * 0.02 + 5)) + rough * (fbm(x * 0.13, -s * 0.13) - 0.45) * 5 + rough * (fbm(x * 0.4, -s * 0.4) - 0.45) * 1.4;
    }
    if (kind === 'coast') {
      const down = 1 - Math.exp(-out * 0.075);
      return y + (sea - 7 - y) * down + rough * (1 - down * 0.6) * (fbm(x * 0.14, -s * 0.14) - 0.5) * 4;
    }
    return y - 62 * (1 - Math.exp((-out * 1.5) / 62)) * (0.8 + 0.4 * fbm(x * 0.03, -s * 0.03)) + rough * (fbm(x * 0.13, -s * 0.13) - 0.45) * 4 + Math.max(0, d - 150) * 0.42 * (0.3 + fbm(x * 0.006, -s * 0.006 + 4));
  };
  /** Metres along the road where the river under the long bridge flows, at the world place x. */
  const river = (x) => {
    const mid = (ride.viaduct.from + ride.viaduct.to) / 2;
    const u = x - roadX(mid);
    return mid + 9 * Math.sin(u * 0.03) + 5 * Math.sin(u * 0.071 + 2);
  };
  if (ride.viaduct) ride.viaduct.river = river;
  /** The valley under the long bridge: it comes down from the left, with steep sides and a nearly flat floor. */
  const valley = (y, x, s, side) => {
    const { from, to, deep } = ride.viaduct;
    const wave = 9 * (fbm(x * 0.012 + 3, 7) - 0.45) * Math.min(1, Math.abs(side) / 30);
    const wall = Math.min(62, (to - from) * 0.38);
    const k = smooth(from + wave - 1, from + wave + wall, s) * (1 - smooth(to + wave - wall, to + wave + 1, s));
    if (!k) return y;
    // the river has a smooth bed, a little lower than the floor
    const bank = smooth(5, 20, Math.abs(s - river(x)));
    const floor = roadY((from + to) / 2) - deep + Math.max(0, -side - 10) * 0.16 + 5 * (fbm(x * 0.03, -s * 0.05) - 0.45) * bank - 2.6 * (1 - bank);
    const rough = Math.min(1, k * 4) * (fbm(x * 0.12, -s * 0.12) - 0.45) * 5 * bank;
    return y + (Math.min(y, floor) - y) * k + rough;
  };
  const land = (x, s) => {
    const side = x - roadX(s);
    const d = Math.abs(side);
    let y = base(x, s, side);
    // the open bend: a sheer drop right beside the road
    if (ride.bend !== null && side > 6) y -= 17 * smooth(6.5, 9.2, side) * smooth(ride.bend + 6, ride.bend + 24, s) * (1 - smooth(ride.bend + 80, ride.bend + 120, s));
    if (tunnel) {
      const hill = roadY(s) + 14.5 * (1 - smooth(28, 95, d)) - 0.14;
      if (inTunnel(s)) return Math.max(y, hill);
      const out = Math.min(Math.abs(s - tunnel.from), Math.abs(s - tunnel.to));
      y += (Math.max(y, hill) - y) * (1 - smooth(0, 38, out)) * smooth(9, 21, d);
    }
    if (sideRoad !== null && side > 4) {
      const flat = Math.max(1 - smooth(6, 26, Math.abs(s - sideRoad)), (1 - smooth(9, 24, d)) * smooth(sideRoad - WALL.length - 60, sideRoad - WALL.length, s) * (1 - smooth(sideRoad + 60, sideRoad + 100, s)));
      y += (roadY(s) - 0.14 - y) * flat * (1 - smooth(70, 130, d));
    }
    for (const o of ride.open) {
      if (o.ground === false || d < 5 || (side < 0 && !o.left)) continue;
      const far = Math.abs(s - o.s);
      if (far < o.half + 34) y += (roadY(o.s) - 0.14 - y) * (1 - smooth(o.half, o.half + 34, far)) * (1 - smooth(o.left ? 130 : 26, o.left ? 190 : 60, d)) * smooth(5, 8, d);
    }
    // flat ground for the railway and the earth track; the hill of the jump belongs to the track
    for (const [way, wide, high] of [[ride.rail, 4, 0], [ride.trail, 2.4, ride.jump?.high ?? 0]]) {
      if (!way || side < 6 || s < way.from || s > way.to) continue;
      const off = Math.abs(side - way.x(s));
      const near = (1 - smooth(wide, wide + 5 + high, off)) * smooth(6, 7.6, side);
      y += (roadY(s) + shoulder(side) + (way.h?.(s) ?? 0) - 0.05 - y) * near;
    }
    if (ride.viaduct) y = valley(y, x, s, side);
    return ride.roads.length ? ride.shape(y, x, s) : y;
  };
  return { land, sea, inTunnel };
}
