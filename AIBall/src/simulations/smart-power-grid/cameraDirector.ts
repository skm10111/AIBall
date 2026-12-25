/**
 * Smart Power Grid camera director: during the race it closes in on what matters and goes back to the wide
 * field shot in between.
 *  - a character says a line → close-up on the speaker; when the other character replies, the camera pans to them;
 *    a speaker far ahead of or far behind the others gets a tighter close-up;
 *  - something big happens (a flight, a free fall, a book read, a legendary skill, the first finish) → close-up
 *    on that character, which outranks a line;
 *  - every shot is held at least MIN_HOLD seconds, so the camera never flickers between two balls.
 * It is drawing only: it never changes the race. The state is advanced in fixed simulation steps (deterministic
 * for every frame worker) and read when drawing.
 */

export type ShotKind = 'wide' | 'talk' | 'talk-far' | 'event' | 'leader';

export interface Shot {
  kind: ShotKind;
  /** the hero framed (−1 = the whole field) */
  hero: number;
  /** when this shot started */
  since: number;
}

/** what the race offers the director at a moment */
export interface ShotCandidates {
  /** the hero saying the line on screen (−1 = nobody) and whether they are far ahead / far behind */
  talker: number;
  talkerFar: boolean;
  /** the hero of the strongest recent event (−1 = none) and its weight (higher wins) */
  event: number;
  eventWeight: number;
  /** nothing else going on: look at this hero (the pure race's leader; absent or −1 = stay wide) */
  leader?: number;
  /** heroes the camera can frame now (on screen, still racing) */
  visible: (hero: number) => boolean;
}

export const ZOOM: Record<ShotKind, number> = { wide: 1, talk: 1.45, 'talk-far': 1.62, event: 1.58, leader: 1.36 };
/** the hook clip's close-up */
export const FOLLOW_ZOOM = 2.8;
/** a shot is held at least this long before another one may cut in */
export const MIN_HOLD = 1.2;
/** an event outranks a shot this much younger than MIN_HOLD (a flight interrupts a line at once) */
const EVENT_CUT = 0.35;

/** the next shot for the candidates (pure) */
export function chooseShot(prev: Shot, t: number, c: ShotCandidates): Shot {
  let want: Omit<Shot, 'since'> = { kind: 'wide', hero: -1 };
  if (c.event >= 0 && c.visible(c.event)) want = { kind: 'event', hero: c.event };
  else if (c.talker >= 0 && c.visible(c.talker)) want = { kind: c.talkerFar ? 'talk-far' : 'talk', hero: c.talker };
  else if (c.leader !== undefined && c.leader >= 0 && c.visible(c.leader)) want = { kind: 'leader', hero: c.leader };
  if (want.kind === prev.kind && want.hero === prev.hero) return prev;
  const held = t - prev.since;
  // the framed hero left the screen (or finished): back to wide at once
  const lost = prev.hero >= 0 && !c.visible(prev.hero);
  const canCut = lost || held >= MIN_HOLD || (want.kind === 'event' && prev.kind !== 'event' && held >= EVENT_CUT);
  return canCut ? { ...want, since: t } : prev;
}

/** the visible window of the zoomed view: draw with scale(z) and translate(−left, −top) */
export interface View {
  z: number;
  left: number;
  top: number;
}

export class CameraDirector {
  shot: Shot = { kind: 'wide', hero: -1, since: 0 };
  z = 1;
  /** focus point in screen (design) pixels */
  fx: number;
  fy: number;
  /** ≥ 0: always follow this hero in a tight close-up (the opening hook's shot) */
  follow = -1;
  /** shots taken this race (for tests and the hook director) */
  readonly log: Shot[] = [];

  constructor(
    readonly W: number,
    readonly H: number,
  ) {
    this.fx = W / 2;
    this.fy = H / 2;
  }

  /**
   * One fixed step: pick the shot, then ease the zoom and the focus toward it. `at(hero)` gives the hero's screen
   * position. `active` false (before GO, in the arena) brings the camera back to the wide shot.
   */
  step(t: number, dt: number, active: boolean, c: ShotCandidates, at: (hero: number) => { x: number; y: number }): void {
    if (this.follow >= 0) {
      const p = at(this.follow);
      const f = Math.min(1, dt * 10);
      this.z += (FOLLOW_ZOOM - this.z) * Math.min(1, dt * 4);
      this.fx += (p.x - this.fx) * f;
      this.fy += (p.y - this.H * 0.03 - this.fy) * f;
      return;
    }
    const next = active ? chooseShot(this.shot, t, c) : this.shot.kind === 'wide' ? this.shot : { kind: 'wide' as const, hero: -1, since: t };
    if (next !== this.shot) {
      this.shot = next;
      this.log.push(next);
    }
    const zt = ZOOM[this.shot.kind];
    let tx = this.W / 2;
    let ty = this.H / 2;
    if (this.shot.hero >= 0) {
      const p = at(this.shot.hero);
      // a little above the ball, so its speech bubble is in the shot
      tx = p.x;
      ty = p.y - this.H * 0.06;
    }
    // a cut eases in about 0.4 s (zoom) and pans a bit faster, so the move reads as a camera, not a jump
    this.z += (zt - this.z) * Math.min(1, dt * 4);
    const k = Math.min(1, dt * 6);
    this.fx += (tx - this.fx) * k;
    this.fy += (ty - this.fy) * k;
  }

  /** the visible window: centred on the focus, but never showing anything outside the normal frame */
  view(): View {
    const z = Math.max(1, this.z);
    const w = this.W / z;
    const h = this.H / z;
    const left = Math.min(this.W - w, Math.max(0, this.fx - w / 2));
    const top = Math.min(this.H - h, Math.max(0, this.fy - h / 2));
    return { z, left, top };
  }
}
