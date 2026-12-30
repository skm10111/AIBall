// Roads that do not follow the one line of the ride: the way over the bridge and round the loop, the other arm of a fork,
// the road on an overbridge. Only where they run; they are drawn in junctions.js.
// A line is measured in metres along it (u) and sideways (x, + = right). Heading: 0 = away from us along -z, + = to the right.

/** Free height under a bridge, and from the road below to the road above (metres). */
export const BRIDGE = { room: 5.1, high: 6.9 };
/** The extra lane beside the road: where its middle is. The loop keeps this distance to the line of the ride. */
export const EXTRA = 6.3;
/** From the edge of the wheels to where the earth begins to fall. */
const BANK = 2.4;
const ease = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A line from its bends. Starts at `start` { x, z, heading } at `at` metres and is worked out backwards to `from` and forwards to `to`. */
function makeLine({ start, at, from, to, bend, high, half = 4.2 }) {
  const n = Math.round(to - from);
  const zero = Math.round(at - from);
  const [X, Z, A] = [new Float64Array(n + 1), new Float64Array(n + 1), new Float64Array(n + 1)];
  const base = at - zero;
  [X[zero], Z[zero], A[zero]] = [start.x, start.z, start.heading];
  for (const way of [-1, 1]) for (let i = zero; way < 0 ? i > 0 : i < n; i += way) {
    const turn = bend(base + i + way / 2) * way;
    const mid = A[i] + turn / 2;
    A[i + way] = A[i] + turn;
    X[i + way] = X[i] + way * Math.sin(mid);
    Z[i + way] = Z[i] - way * Math.cos(mid);
  }
  let y = high ?? (() => 0);
  const line = {
    from: base, to: base + n, half,
    /** Its height can be set later, when it is known what it crosses. */
    set high(f) {
      y = f;
    },
    at(u, x = 0) {
      const q = u - base;
      const i = Math.floor(clamp(q, 0, n - 1));
      const f = q - i; // before the start and after the end it goes straight on
      const a = A[i] + (A[i + 1] - A[i]) * clamp(f, 0, 1);
      let [px, pz] = [X[i], Z[i]];
      if (f < 0 || f > 1) [px, pz] = f < 0 ? [px + f * Math.sin(a), pz - f * Math.cos(a)] : [X[i + 1] + (f - 1) * Math.sin(a), Z[i + 1] - (f - 1) * Math.cos(a)];
      else {
        const [f2, f3] = [f * f, f * f * f];
        const mix = (V, d0, d1) => (2 * f3 - 3 * f2 + 1) * V[i] + (f3 - 2 * f2 + f) * d0 + (3 * f2 - 2 * f3) * V[i + 1] + (f3 - f2) * d1;
        [px, pz] = [mix(X, Math.sin(A[i]), Math.sin(A[i + 1])), mix(Z, -Math.cos(A[i]), -Math.cos(A[i + 1]))];
      }
      return { x: px + x * Math.cos(a), y: y(u), z: pz + x * Math.sin(a), heading: a };
    },
  };
  return line;
}

/** Adds near(x, z): the nearest point of a road. shift: its middle is beside the line. from, to: the part that is a road. */
function road(name, line, { from = line.from, to = line.to, half = 4.2, shift = 0, ...more } = {}) {
  const STEP = 3;
  const points = [];
  for (let u = from; ; u = Math.min(to, u + STEP)) {
    points.push({ u, ...line.at(u, shift) });
    if (u >= to) break;
  }
  const box = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)), Math.min(...points.map((p) => p.z)), Math.max(...points.map((p) => p.z))];
  return {
    name, line, from, to, half, shift, box, ...more,
    at: (u, x = 0) => line.at(u, x),
    near(x, z, most = 60) {
      if (x < box[0] - most || x > box[1] + most || z < box[2] - most || z > box[3] + most) return null;
      let best = most * most;
      let k = -1;
      for (let i = 0; i < points.length; i++) {
        const d = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
        if (d < best) [best, k] = [d, i];
      }
      if (k < 0) return null;
      const p = points[k];
      const along = clamp((x - p.x) * Math.sin(p.heading) - (z - p.z) * Math.cos(p.heading), -STEP, STEP);
      const u = clamp(p.u + along, from, to);
      const q = line.at(u, shift);
      return { d: Math.hypot(q.x - x, q.z - z), u, y: q.y };
    },
  };
}

/** Gentle hills or bends: a few waves that fit together. */
const waves = (rr, count, short, long) => {
  const list = Array.from({ length: count }, () => [rr(short, long), rr(0, 6.28), rr(0.6, 1)]);
  return (u) => list.reduce((sum, [l, p, a]) => sum + a * Math.sin(u / l + p), 0) / count;
};

/**
 * Two hairpins on a mountainside, and then the ledge on which the rest of the ride goes on. Every leg runs along the slope.
 * down: we come from above (left of the ledge), otherwise from below (right of it).
 */
function buildPins(ride, rr, { main, roads, put }) {
  const { pins } = ride;
  const { roadX, roadY } = ride;
  const { bends, join, down } = pins; // bends: { from, to } in metres
  const FALL = 0.4; // how steep the mountainside is
  const start = main(join);
  // left, then right when we climb; right, then left when we come down
  const turns = down ? [1, -1] : [-1, 1];
  const sway = waves(rr, 3, 40, 80);
  const first = bends[0].from;
  const bend = (u) => {
    for (const [i, b] of bends.entries()) if (u > b.from && u < b.to) return ((turns[i] * Math.PI) / (b.to - b.from - pins.soft)) * Math.min(1, (u - b.from) / pins.soft, (b.to - u) / pins.soft);
    return u < first ? 0.0016 * sway(u) * ease(first - 40, first - 130, u) : 0;
  };
  const line = makeLine({ start, at: join, from: -340, to: join, bend });
  // height: steep on the legs, nearly flat in the bends, and in the end as steep as the ledge
  const goal = roadY(join + 0.5) - roadY(join - 0.5);
  const way = down ? -1 : 1;
  const steep = (u) => {
    const flat = bends.reduce((m, b) => Math.max(m, ease(b.from - 14, b.from + 6, u) * (1 - ease(b.to - 6, b.to + 14, u))), 0);
    const leg = u < first ? 0.05 : pins.steep;
    const own = way * (leg + (0.035 - leg) * flat);
    return own + (goal - own) * ease(bends[1].to - 16, join, u);
  };
  const from = Math.floor(line.from);
  const H = new Float64Array(Math.ceil(join - from) + 2);
  for (let i = 1; i < H.length; i++) H[i] = H[i - 1] + steep(join - i + 0.5); // so much lower than the ledge, i metres before it
  line.high = (u) => {
    const q = clamp(join - u, 0, H.length - 1.001);
    const i = Math.floor(q);
    return start.y - H[i] - (H[i + 1] - H[i]) * (q - i);
  };
  ride.where = (s, x = 0) => (s < join ? line : ride.main).at(s, x);
  roads.pass = { at: ride.where };
  pins.line = line;
  const tops = bends.map((b) => (b.from + b.to) / 2);
  // valley: the side of each leg on which the land falls
  put(road('leg0', line, { from: line.from, to: tops[0], valley: 1 }));
  put(road('leg1', line, { from: tops[0], to: tops[1], valley: -1 }));
  put(road('leg2', line, { from: tops[1], to: join, valley: 1 }));
  const north = Math.max(-line.at(tops[0]).z, join);
  /** From here on the ledge is a road like any other: rails and posts stand there again. */
  pins.clear = north + 34;
  const ledge = road('ledge', { at: main, from: join, to: north + 90 }, { from: join, to: north + 90, valley: 1 });
  const far = line.at(bends[0].from).x - start.x; // the leg on which we come
  const [edge, tilt] = [Math.max(8, far + 9), way * 0.05];
  /** The mountainside without any road. */
  const slope = (x, s) => {
    const side = x - start.x;
    const rough = (Math.sin(x * 0.11 + s * 0.05) + Math.sin(s * 0.13 - x * 0.04)) * 0.7;
    const y = start.y - tilt * clamp(join - s, 0, 420) + rough;
    return side < edge ? y - FALL * Math.max(side, -170) : y - FALL * edge - 62 * (1 - Math.exp((-(side - edge) * 1.1) / 62));
  };
  ride.shape = (y, x, s) => {
    const side = x - roadX(s);
    const wild = (1 - ease(north + 20, north + 85, s)) * (1 - ease(200, 320, Math.abs(side)));
    if (!wild) return y;
    // every leg pulls the ground to its own height, the nearer the stronger
    let [sum, all, least] = [0, 0, 1e3];
    for (const r of [...ride.roads, ledge]) {
      const q = r.near(x, -s, 90);
      if (!q) continue;
      const p = r.at(q.u);
      const off = (x - p.x) * Math.cos(p.heading) + (-s - p.z) * Math.sin(p.heading);
      // on the side of the valley the road stands on a wall
      const wall = r !== ledge && off * r.valley > 0;
      const out = Math.max(0, q.d - r.half - (wall ? 0.5 : BANK));
      if (out <= 0) return r === ledge && q.u >= join + 1 ? y : q.y - 0.42;
      const w = (1 - ease(55, 90, q.d)) / out;
      sum += w * (q.y - 0.3 - (wall ? pins.wall * ease(0, 1.6, out) : 0));
      all += w;
      least = Math.min(least, out);
    }
    const w = least ** 2 / 26 ** 3;
    const own = (sum + w * slope(x, s)) / (all + w);
    return y + (own - y) * wild;
  };
  const row = (a, b, step) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);
  ride.fine = { from: -60, to: north + 92, step: 2, cols: [...row(Math.min(0, far) - 60, Math.min(0, far) - 22, 5), ...row(Math.min(0, far) - 20, Math.max(0, far) + 22, 1.8), ...row(Math.max(0, far) + 26, Math.max(0, far) + 70, 5)] };
}

/** Builds the roads that the moments of the ride asked for. Called when the line of the ride is known. rr: chance. */
export function buildWays(ride, rr) {
  const { roadX, roadY, wide } = ride;
  const main = (s, x = 0) => ({ x: roadX(s) + x, y: roadY(s), z: -s, heading: Math.atan((roadX(s + 1) - roadX(s - 1)) / 2) });
  const roads = {};
  ride.roads = [];
  const put = (r) => {
    roads[r.name] = r;
    ride.roads.push(r);
  };
  ride.decks = []; // bridges: { road, u0, u1, left, right, s }
  /** Up to here (metres) the ride has a line of its own, which can turn all the way round. */
  ride.join = ride.ramp?.join ?? ride.pins?.join ?? null;

  const { ramp, fork, over, pins, viaduct } = ride;
  if (pins) buildPins(ride, rr, { main, roads, put });
  else if (ramp) {
    // the line of the ride before the highway, from the merging lane backwards: round the loop, over the bridge, along the country road
    const { join, curve, ease: soft } = ramp;
    const start = main(join);
    const total = 1.5 * Math.PI + start.heading;
    const most = total / (join - curve - soft);
    const sway = waves(rr, 3, 45, 90);
    const line = makeLine({
      start, at: join, from: -340, to: join,
      bend: (u) => (u > curve ? most * Math.min(1, (u - curve) / soft, (join - u) / soft) : 0.0011 * sway(u) * ease(curve - 130, curve - 230, u)),
    });
    let cross = curve;
    const beside = (u) => {
      const p = line.at(u);
      return p.x - roadX(-p.z);
    };
    while (beside(cross) > -6.5 && cross > curve - 200) cross -= 0.25;
    const top = roadY(-line.at(cross).z) + BRIDGE.high;
    const hills = waves(rr, 2, 38, 70);
    const depth = Array.from({ length: Math.ceil(join - cross) + 2 }, (_, i) => -line.at(Math.min(join, cross + i)).z);
    const highway = (u) => {
      const q = clamp(u - cross, 0, depth.length - 1.001);
      const i = Math.floor(q);
      return roadY(depth[i] + (depth[i + 1] - depth[i]) * (q - i));
    };
    line.high = (u) => {
      // in the end it has the height of the highway beside it
      if (u > cross) return top + (highway(u) - top) * ease(cross + 38, join - 14, u);
      const low = top - BRIDGE.high + 0.8 + 1.6 * hills(u);
      return low + (top - low) * ease(cross - 215, cross - 34, u);
    };
    // the country road itself goes straight on where the ramp leaves it
    const tail = makeLine({ start: line.at(curve), at: curve, from: curve, to: curve + 900, bend: (u) => 0.0009 * sway(u) * ease(curve + 120, curve + 220, u) });
    // where the ramp leaves it, both are at the same height
    const level = line.at(curve).y;
    tail.high = (u) => {
      const own = level + (top - BRIDGE.high + 0.5 - level) * ease(curve + 40, curve + 260, u);
      const near = 1 - ease(curve + 14, curve + 80, u);
      return near ? own + (line.at(Math.min(u, join)).y - own) * near : own;
    };
    const both = { from: line.from, to: tail.to, at: (u, x) => (u <= curve ? line : tail).at(u, x) };
    put(road('road', both));
    put(road('ramp', line, { from: curve - 110, to: join, half: 2.7, shift: EXTRA }));
    Object.assign(ramp, { cross, line, bridge: -line.at(cross).z });
    ride.decks.push({ road: roads.road, u0: cross - 24.5, u1: cross + 27, piers: [-15.6, 0, 17], left: 5.1, right: 9.7, s: ramp.bridge });
    ride.where = (s, x = 0) => (s < join ? line : ride.main).at(s, x);
  } else ride.where = main;
  ride.main = { at: main };

  if (fork) {
    // the other arm: it leaves our line slowly and then runs its own way
    const { s, side } = fork;
    const start = main(s);
    const sway = waves(rr, 2, 60, 100);
    const line = makeLine({ start, at: s, from: s, to: s + 620, bend: (u) => -side * 0.0034 * ease(s, s + 25, u) * (1 - ease(s + 60, s + 95, u)) + 0.0012 * sway(u) * ease(s + 110, s + 190, u) });
    const hills = waves(rr, 2, 45, 80);
    // near the fork both have the same height
    const slope = (roadY(s + 1) - roadY(s - 1)) / 2;
    line.high = (u) => {
      const p = line.at0(u);
      const ours = roadY(clamp(-p.z, s, s + 160));
      return ours + (roadY(s) + slope * (u - s) * 0.4 + 3 * hills(u) - ours) * ease(s + 75, s + 210, u);
    };
    line.at0 = (u) => ({ z: start.z - (u - s) * Math.cos(start.heading) });
    const both = { from: s, to: line.to, at: (u, x) => (u <= s ? main(u, x) : line.at(u, x)) };
    put(road('branch', both, { from: s }));
    // the point where the two roads have parted: there stands the island
    let nose = s;
    const gap = (u) => {
      const p = line.at(u, side * 4.2);
      return side * (roadX(-p.z) - side * 4.2 - p.x);
    };
    while (gap(nose) < 1.6 && nose < s + 200) nose += 0.5;
    fork.nose = nose;
  }

  if (viaduct) {
    const { from, to } = viaduct;
    const spans = Math.max(3, Math.round((to - from) / viaduct.span));
    const piers = Array.from({ length: spans - 1 }, (_, i) => from + ((to - from) * (i + 1)) / spans);
    ride.decks.push({ road: { at: main }, u0: from, u1: to, piers, left: 5.1, right: 5.1, s: (from + to) / 2, tall: true });
  }

  if (over) {
    const p = main(over.s);
    const turn = Math.PI / 2 - over.skew;
    const mid = wide ? -6.5 : 0;
    const start = { x: p.x + mid, z: p.z, heading: p.heading + turn };
    const line = makeLine({ start, at: 0, from: -420, to: 420, bend: () => 0 });
    const top = p.y + BRIDGE.high;
    line.high = (u) => top - (BRIDGE.high - 0.8) * ease(45, 215, Math.abs(u));
    put(road('over', line));
    const reach = (wide ? 25.6 : 19.2) / Math.cos(over.skew);
    ride.decks.push({ road: roads.over, u0: -reach, u1: reach, piers: (wide ? [-16.3, 0, 16.3] : [-9.4, 9.4]).map((q) => q / Math.cos(over.skew)), left: 5.1, right: 5.1, s: over.s });
  }

  /** The place of something that drives on another road than we do: 'main' is the highway, also where we are not on it yet. */
  ride.spot = (name, s, x = 0) => (name ? (roads[name] ?? ride.main).at(s, x) : ride.where(s, x));
  /** Is a road that is not ours nearer than `more` metres to its edge? */
  const merging = (x, z, more) => !!ramp && -z > ramp.join - 5 && -z < ramp.end + 5 && x > roadX(-z) && x < roadX(-z) + EXTRA + 2.7 + BANK + more;
  ride.close = (x, z, more = 0) => merging(x, z, more) || ride.roads.some((r) => {
    const q = r.near(x, z, r.half + BANK + more + 4);
    return !!q && q.d < r.half + BANK + more;
  });
  /** The ground beside these roads: dams and cuttings with slopes of 1 to 2. Our own road wins, so that it is free under a bridge. */
  if (!pins) ride.shape = (y, x, s) => {
    const list = ride.roads.map((r) => [r, r.near(x, -s, 50)]).filter(([, q]) => q).sort((a, b) => b[1].d - a[1].d);
    for (const [r, q] of list) {
      const out = Math.max(0, q.d - r.half - BANK);
      y = out ? clamp(y, q.y - 0.2 - out * 0.5, q.y - 0.2 + out * 0.5) : q.y - 0.42;
    }
    const side = x - roadX(s);
    const right = ramp && s > ramp.join - 60 && s < ramp.end + 20 ? 11 : 8;
    const out = Math.max(0, side - right, (wide ? -20.6 : -8) - side);
    return clamp(y, roadY(s) - 0.14 - out * 0.62, roadY(s) - 0.14 + out * 0.62);
  };
  /** Where the ground is drawn finer: from and to in metres along our road, metres between two rows, and more columns beside it. */
  if (ride.roads.length && !pins) {
    const row = (a, b, step) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);
    const reach = (r, from, to, more) => {
      const s = row(from, to, 4).map((u) => -r.at(u).z);
      return [Math.min(...s) - more, Math.max(...s) + more];
    };
    const bands = [];
    if (ramp) bands.push([...reach(roads.road, -300, ramp.curve + 330, 24)], [...reach(roads.ramp, ramp.curve, ramp.join - 40, 22)]);
    if (fork) bands.push([fork.s - 20, fork.s + 460]);
    if (over) bands.push([...reach(roads.over, -230, 230, 24)]);
    ride.fine = {
      from: Math.min(...bands.map((b) => b[0])), to: Math.max(...bands.map((b) => b[1])), step: fork ? 3 : 2,
      cols: ramp ? [...row(-700, -36, 7), ...row(-32, 140, 2.5), ...row(146, 420, 7)] : fork ? row(0, 135, 3).map((x) => -x * fork.side) : [...row(-260, -44, 6), ...row(-40, 40, 2.5), ...row(46, 260, 6)],
    };
  }
  /** The part of our own road, in metres, where no rail, post or sign can stand at this side. */
  ride.gaps = (side) => [
    ...(ramp && side > 0 ? [[ramp.join - 75, ramp.end + 12]] : []),
    ...(fork && side === -fork.side ? [[fork.s - 8, fork.nose + 45]] : []),
    ...(over ? [[over.s - 12, over.s + 12]] : []),
    ...(pins ? [[-1e4, pins.clear]] : []),
    ...(viaduct ? [[viaduct.from - 1, viaduct.to + 1]] : []),
  ];
}
