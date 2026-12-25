import type { CinemaSettings } from '../../types/settings';
import type { Announcement, CamKey, CloseFinish, EntEvent, PresentationPlan, RecFrame, SlowWindow } from '../../types/presentation';
import type { TemplateCapabilities } from './capabilities';
import { REC_DT, type Recording } from './recorder';
import { TimeMap, slowExtra } from './timeMap';

export const PLAN_VERSION = 1;

/** Close-finish thresholds at sensitivity 1 (scaled by CinemaSettings.closeSensitivity). */
export const CLOSE = {
  /** time behind the winner of the runner-up, seconds */
  timeGap: 0.7,
  /** progress behind the winner when the winner crosses (share of the course) */
  progressGap: 0.035,
  /** third place for a three-way finish */
  timeGap3: 1.0,
  progressGap3: 0.05,
};
/** leader progress from which the final stretch starts */
export const FINAL_STRETCH = 0.8;
/** sim seconds before the crossing at which the close-finish presentation starts */
const CLOSE_LEAD_IN = 1.5;

interface CompAt {
  x: number;
  y: number;
  p: number;
  done: boolean;
  out: boolean;
  visible: boolean;
}

function compsAt(f: RecFrame): CompAt[] {
  const out: CompAt[] = [];
  for (let i = 0; i + 3 < f.c.length; i += 4) {
    const fl = f.c[i + 3];
    out.push({ x: f.c[i], y: f.c[i + 1], p: f.c[i + 2], done: (fl & 1) !== 0, out: (fl & 2) !== 0, visible: (fl & 4) !== 0 });
  }
  return out;
}

function frameAt(rec: Recording, t: number): RecFrame {
  const i = Math.max(0, Math.min(rec.frames.length - 1, Math.round(t / REC_DT)));
  return rec.frames[i];
}

const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const upper = (s: string) => s.toUpperCase();

/** a deterministic pick from a list (no Math.random) */
function pick<T>(list: readonly T[], key: number): T {
  return list[Math.abs(Math.floor(key)) % list.length];
}

export interface PlanOptions {
  endAfterResult: boolean;
  /** seed, used only for deterministic wording choices */
  seed: number;
  /** stretches the template wants to play faster (never counted as slow motion) */
  fast?: readonly SlowWindow[];
  /** headlines outside these sim times are left out */
  headlinesFrom?: number;
  headlinesTo?: number;
  /** false: nothing about who is in front on the track */
  trackHeadlines?: boolean;
  /** no headlines during these stretches */
  mute?: ReadonlyArray<readonly [number, number]>;
}

/**
 * The director: turns a pre-pass recording into a presentation plan. Everything here is a pure function
 * of the recording and the settings, so the preview, every render worker and the preflight get the
 * same plan. It never changes the simulation — only how it is shown.
 */
export function directPlan(rec: Recording, cinema: CinemaSettings, caps: TemplateCapabilities, opts: PlanOptions): PresentationPlan {
  const comps = rec.competitors;
  const n = comps.length;
  const res = rec.result;
  const tw = res ? res.finishTime : -1;
  const start = rec.startTime;
  const winnerEvent = rec.events.find((e) => e.type === 'winner');
  const winnerIdx = winnerEvent?.comps?.length ? winnerEvent.comps[0] : res?.winner ? comps.findIndex((c) => c.name === res.winner) : -1;
  const winner = winnerIdx >= 0 && comps[winnerIdx] ? { index: winnerIdx, name: comps[winnerIdx].name, color: comps[winnerIdx].color } : null;

  // ---- close finish -----------------------------------------------------------------------------------------
  let close: CloseFinish | null = null;
  if (caps.closeFinish && winner && n >= 2 && tw > 0) close = detectClose(rec, winner.index, tw, cinema.closeSensitivity, caps.linearProgress);

  // ---- slow motion windows --------------------------------------------------------------------------------
  const windows: SlowWindow[] = [];
  if (cinema.slowMotion) {
    if (close?.detected) {
      windows.push({ s0: tw - 0.45, s1: tw + 0.12, rate: cinema.slowSpeed, rampIn: 0.95, rampOut: 0.4, reason: 'close-finish' });
    } else if (caps.closeFinish && winner && tw > 0 && !cinema.slowCloseOnly) {
      // a decisive finish: a brief, gentle slow-down on the winner crossing the line (no suspense claims)
      windows.push({ s0: tw - 0.08, s1: tw + 0.12, rate: Math.max(cinema.slowSpeed, 0.6), rampIn: 0.25, rampOut: 0.3, reason: 'winner' });
    }
    if (!cinema.slowCloseOnly && !caps.closeFinish) {
      for (const e of rec.events) {
        if (e.type !== 'slowmo' || !e.dur || !e.scale) continue;
        const rate = Math.max(0.15, Math.min(0.9, e.scale));
        windows.push({ s0: e.t, s1: e.t + e.dur * rate, rate, rampIn: 0.1, rampOut: 0.15, reason: 'template' });
      }
    }
    // bounded: never more than slowMaxSeconds of extra video
    for (let guard = 0; guard < 12 && windows.length && slowExtra(windows) > cinema.slowMaxSeconds + 1e-6; guard++) {
      for (const w of windows) {
        const mid = (w.s0 + w.s1) / 2;
        const half = ((w.s1 - w.s0) / 2) * 0.75;
        w.s0 = mid - half;
        w.s1 = mid + half;
        w.rampIn *= 0.85;
        w.rampOut *= 0.85;
      }
    }
    if (windows.length && slowExtra(windows) > cinema.slowMaxSeconds + 1e-6) windows.length = 0;
  }
  const slowed = opts.fast?.length ? slowExtra(windows) : -1;
  if (opts.fast?.length) windows.push(...opts.fast);
  const tm = new TimeMap(windows, rec.duration);

  // ---- length ------------------------------------------------------------------------------------------------
  // ending after the result: the celebration, never padding; otherwise exactly the requested duration
  // (slow motion then shortens the tail after the result instead of lengthening the video)
  let finalDuration = rec.duration;
  if (opts.endAfterResult && tw >= 0) finalDuration = Math.min(tm.presAt(rec.duration), tm.presAt(tw) + cinema.celebrationSeconds);
  finalDuration = Math.max(REC_DT, finalDuration);
  const simEnd = tm.simAt(finalDuration);

  // ---- camera ------------------------------------------------------------------------------------------------
  const camera = caps.camera && cinema.dynamicCamera && n >= 1 && rec.width > 0 ? directCamera(rec, cinema, close, winner?.index ?? -1, tw) : null;

  // ---- announcements -------------------------------------------------------------------------------------
  const announcements = cinema.announcements
    ? directAnnouncements(rec, cinema, caps, close, tw, tm, opts.seed, opts.headlinesFrom, opts.headlinesTo, opts.trackHeadlines, opts.mute)
    : [];

  // ---- ending ------------------------------------------------------------------------------------------------
  const engagement =
    cinema.engagementMessage && winner && n >= 2 && tw >= 0
      ? {
          at: tm.presAt(tw) + Math.min(1, cinema.celebrationSeconds * 0.35),
          text: pick([`Did you pick ${winner.name}?`, 'Did your color win?', 'Comment your winner!', `Team ${winner.name}? Comment below!`], opts.seed + winner.index),
        }
      : null;

  // ---- stats (for the entertainment score and the sidecar) --------------------------------------------------
  const meaningful = rec.events.filter((e) => e.type !== 'slowmo' && e.type !== 'winner').map((e) => e.t);
  const moments = [...meaningful, ...rec.happenings].filter((t) => t >= start && (tw < 0 || t <= tw)).sort((a, b) => a - b);
  const endAction = tw >= 0 ? tw : Math.min(rec.seconds, rec.duration);
  let longestQuiet = 0;
  let prev = start;
  for (const t of [...moments, endAction]) {
    longestQuiet = Math.max(longestQuiet, tm.presAt(t) - tm.presAt(prev));
    prev = Math.max(prev, t);
  }
  const actionSeconds = Math.max(1, tm.presAt(endAction) - tm.presAt(start));
  const dedup: number[] = [];
  for (const t of moments) if (!dedup.length || t - dedup[dedup.length - 1] >= 0.5) dedup.push(t);
  const count = (type: EntEvent['type']) => rec.events.filter((e) => e.type === type).length;
  const eventTypes = [...new Set(rec.events.filter((e) => e.t >= start && e.type !== 'slowmo' && e.type !== 'race-start').map((e) => e.type))].sort();
  const firstMoment = moments.length ? tm.presAt(moments[0]) - tm.presAt(start) : -1;
  const blocks = Math.max(1, Math.ceil(actionSeconds / 5));
  const hit = new Set(moments.map((t) => Math.min(blocks - 1, Math.floor((tm.presAt(t) - tm.presAt(start)) / 5))));
  // mobile-first visibility and camera checks (preflight)
  const i0 = Math.max(0, Math.round(start / REC_DT));
  const i1 = Math.max(i0 + 1, Math.min(rec.frames.length, Math.round(endAction / REC_DT)));
  let zSum = 0;
  let travel = 0;
  if (camera) {
    for (let i = i0; i < i1 && i < camera.length; i++) {
      const k = camera[i];
      zSum += k.z;
      if (i > i0) {
        const p = camera[i - 1];
        travel += (Math.hypot(k.x - p.x, k.y - p.y) * k.z) / Math.max(1, rec.width) + Math.abs(k.z - p.z);
      }
    }
  }
  const nKeys = camera ? Math.max(1, Math.min(i1, camera.length) - i0) : 1;
  const avgZoom = camera ? zSum / nKeys : 1;
  const racerPx = rec.racerR > 0 ? Math.round(rec.racerR * cinema.ballScale * avgZoom * (1080 / Math.max(1, Math.min(rec.width, rec.height))) * 10) / 10 : 0;
  const camMotion = camera ? Math.round((travel / Math.max(1, (i1 - i0) * REC_DT)) * 100) / 100 : 0;
  let closeFramed: boolean | undefined;
  if (close?.detected && camera && tw >= 0) {
    const ki = Math.min(camera.length - 1, Math.round(tw / REC_DT));
    const k = camera[ki];
    const cs = compsAt(frameAt(rec, tw));
    const hw = rec.width / (2 * k.z);
    const hh = rec.height / (2 * k.z);
    closeFramed = close.leaders.every((li) => {
      const q = cs[li];
      return !q || (Math.abs(q.x - k.x) <= hw && Math.abs(q.y - k.y) <= hh);
    });
  }
  const textCount = new Map<string, number>();
  for (const a of announcements) textCount.set(a.text, (textCount.get(a.text) ?? 0) + 1);
  const repeatedHeadline = Math.max(0, ...textCount.values());

  return {
    version: PLAN_VERSION,
    profile: cinema.profile,
    windows,
    camDt: REC_DT,
    camera,
    announcements,
    closeFinish: close,
    resultTime: tw,
    winner,
    finalDuration,
    simEnd,
    engagement,
    cues: cinema.announcements,
    loopFade: cinema.loopTransition ? Math.min(0.4, cinema.celebrationSeconds * 0.2) : 0,
    thumbnailTime: thumbnailMoment(rec, tm, tw, start),
    stats: {
      introSeconds: start,
      events: meaningful.length,
      leadChanges: count('lead-change'),
      overtakes: count('overtake'),
      comebacks: count('comeback'),
      announcements: announcements.length,
      slowMotionSeconds: Math.round((slowed >= 0 ? slowed : tm.presAt(rec.duration) - rec.duration) * 100) / 100,
      longestQuiet: Math.round(longestQuiet * 100) / 100,
      eventRate: Math.round((dedup.length / actionSeconds) * 100) / 10,
      eventTypes,
      firstMoment: Math.round(firstMoment * 100) / 100,
      actionSeconds: tw >= 0 ? Math.round(actionSeconds * 100) / 100 : -1,
      coverage: Math.round((hit.size / blocks) * 100) / 100,
      racerPx,
      camMotion,
      closeFramed,
      repeatedHeadline,
    },
  };
}

/**
 * Close finish, judged on the real race at the moment the winner crosses. A finish is close only on evidence: the runner-up's own measured crossing within the time limit, or —
 * when it never crossed in the recording — both a small progress gap and a small estimated time gap.
 * Templates whose progress is not linear in distance (mazes, portals) only count measured crossings.
 */
export function detectClose(rec: Recording, winner: number, tw: number, sensitivity: number, linearProgress = true): CloseFinish {
  const at = compsAt(frameAt(rec, tw));
  const before = compsAt(frameAt(rec, Math.max(0, tw - 1)));
  const gaps: Array<{ i: number; pGap: number; tGap: number; measured: boolean }> = [];
  for (let i = 0; i < at.length; i++) {
    if (i === winner || at[i].out || !at[i].visible) continue;
    const pGap = Math.max(0, 1 - at[i].p);
    let tGap = Infinity;
    let measured = false;
    // its own crossing, if it happens within the recording
    for (let k = Math.round(tw / REC_DT); k < rec.frames.length; k++) {
      const c = compsAt(rec.frames[k])[i];
      if (c?.done) {
        tGap = rec.frames[k].t - tw;
        measured = true;
        break;
      }
    }
    if (!Number.isFinite(tGap)) {
      const rate = (at[i].p - (before[i]?.p ?? 0)) / 1;
      tGap = rate > 1e-4 ? pGap / rate : Infinity;
    }
    if (at[i].done && pGap === 0) {
      tGap = 0;
      measured = true;
    }
    gaps.push({ i, pGap, tGap, measured });
  }
  gaps.sort((a, b) => a.tGap - b.tGap || a.pGap - b.pGap);
  const s = sensitivity;
  const isClose = (g: { pGap: number; tGap: number; measured: boolean }, tLim: number, pLim: number) =>
    g.measured ? g.tGap <= tLim * s : linearProgress && g.tGap <= tLim * s && g.pGap <= pLim * s;
  const second = gaps[0];
  const detected = !!second && isClose(second, CLOSE.timeGap, CLOSE.progressGap);
  const third = gaps[1];
  const way = detected && third && isClose(third, CLOSE.timeGap3, CLOSE.progressGap3) ? 3 : 2;
  return {
    detected,
    leaders: detected ? [winner, ...gaps.slice(0, way - 1).map((g) => g.i)] : [winner],
    progressGap: second ? Math.round(second.pGap * 1e4) / 1e4 : 1,
    timeGap: second && second.tGap < 99 ? Math.round(second.tGap * 1000) / 1000 : 99,
    t: tw,
    way: detected ? way : 1,
  };
}

/** Camera keys per recorded frame (draw-space focus + zoom), smoothed in simulation time. */
function directCamera(rec: Recording, c: CinemaSettings, close: CloseFinish | null, winner: number, tw: number): CamKey[] {
  const W = rec.width;
  const H = rec.height;
  const keys: CamKey[] = [];
  let x = W / 2;
  let y = H / 2;
  let z = 1;
  const fit = (minX: number, maxX: number, minY: number, maxY: number, zCap: number, fillW = 0.78, fillH = 0.55) => {
    const zw = (W * fillW) / Math.max(1, maxX - minX);
    const zh = (H * fillH) / Math.max(1, maxY - minY);
    return Math.max(1, Math.min(zCap, zw, zh));
  };
  rec.frames.forEach((f, idx) => {
    const cs = compsAt(f);
    const visible = cs.map((q, i) => ({ ...q, i })).filter((q) => q.visible && !q.out);
    const active = visible.filter((q) => !q.done);
    const pool = active.length ? active : visible;
    const rank = new Map<number, number>();
    f.order.forEach((ci, r) => rank.set(ci, r));
    let tx = W / 2;
    let ty = H / 2;
    let tz = 1;
    let tau = c.cameraSmoothing;
    // competitors that must stay in frame whatever the smoothing does (the leader; the close-finish leaders)
    let mustSee: Array<{ x: number; y: number }> = [];
    if (pool.length) {
      const sorted = [...pool].sort((a, b) => (rank.get(a.i) ?? 99) - (rank.get(b.i) ?? 99));
      const lead = sorted[0];
      // typical competitor radius in draw units (framing margin)
      const r = 22;
      if (!f.started) {
        // opening: close on the start gate, everyone in frame
        let mx = Infinity;
        let Mx = -Infinity;
        let my = Infinity;
        let My = -Infinity;
        let sx = 0;
        let sy = 0;
        for (const q of pool) {
          mx = Math.min(mx, q.x);
          Mx = Math.max(Mx, q.x);
          my = Math.min(my, q.y);
          My = Math.max(My, q.y);
          sx += q.x;
          sy += q.y;
        }
        tx = sx / pool.length;
        ty = sy / pool.length;
        tz = fit(mx - r * 4, Mx + r * 4, my - r * 6, My + r * 4, Math.max(c.zoomMax, 1.3), 0.86, 0.5);
        tau = 0.35;
      } else {
        const top = sorted.slice(0, Math.min(3, sorted.length));
        const weights = c.cameraTracking === 'leader' ? [6, 1, 0.5] : [3, 2, 1.5];
        let sx = 0;
        let sy = 0;
        let sw = 0;
        sorted.forEach((q, k) => {
          const w = k < 3 ? weights[k] : c.cameraTracking === 'leader' ? 0.1 : 0.5;
          sx += q.x * w;
          sy += q.y * w;
          sw += w;
        });
        tx = sx / sw;
        ty = sy / sw;
        const mx = Math.min(...top.map((q) => q.x));
        const Mx = Math.max(...top.map((q) => q.x));
        const my = Math.min(...top.map((q) => q.y));
        const My = Math.max(...top.map((q) => q.y));
        tz = Math.max(c.zoomMin, fit(mx - r * 3, Mx + r * 3, my - r * 3, My + r * 3, c.zoomMax));
        mustSee = [lead];
        // final stretch: lean towards the finish line
        if (f.finish && lead.p >= FINAL_STRETCH && !lead.done) {
          const k = Math.min(1, (lead.p - FINAL_STRETCH) / (1 - FINAL_STRETCH));
          const fy = (f.finish[1] + f.finish[3]) / 2;
          ty = ty + (fy - ty) * 0.35 * k;
          tz = Math.max(tz, 1 + (c.finalStretchZoom - 1) * k);
          tz = Math.min(tz, fit(mx - r * 3, Mx + r * 3, Math.min(my, fy) - r * 3, Math.max(My, fy) + r * 3, c.finalStretchZoom));
        }
        // close finish: frame the leaders and the line
        if (close?.detected && f.t >= tw - CLOSE_LEAD_IN && f.t <= tw + 0.6) {
          const ls = close.leaders.map((i) => cs[i]).filter((q) => q && q.visible);
          if (ls.length) {
            const fy = f.finish ? (f.finish[1] + f.finish[3]) / 2 : ls[0].y;
            const lx = ls.reduce((a, q) => a + q.x, 0) / ls.length;
            const ly = ls.reduce((a, q) => a + q.y, 0) / ls.length;
            tx = lx;
            ty = (ly + fy) / 2;
            const minX = Math.min(...ls.map((q) => q.x));
            const maxX = Math.max(...ls.map((q) => q.x));
            const minY = Math.min(fy, ...ls.map((q) => q.y));
            const maxY = Math.max(fy, ...ls.map((q) => q.y));
            tz = fit(minX - r * 4, maxX + r * 4, minY - r * 5, maxY + r * 5, c.closeFinishZoom, 0.8, 0.6);
            tau = Math.min(tau, 0.3);
            mustSee = ls;
          }
        }
      }
    }
    // after the result: the winner
    if (winner >= 0 && tw >= 0 && f.t > tw + 0.25 && cs[winner]?.visible) {
      tx = cs[winner].x;
      ty = cs[winner].y;
      tz = Math.max(1, Math.min(c.zoomMax + 0.1, 1.35));
    }
    const a = idx === 0 ? 1 : 1 - Math.exp(-REC_DT / Math.max(0.05, tau));
    x += (tx - x) * a;
    y += (ty - y) * a;
    z += (tz - z) * a;
    if (f.t > tw + 0.25 && tw >= 0) mustSee = [];
    // keep the zoomed view inside the arena, with the must-see competitors in frame (push the view, and
    // zoom out when pushing is not enough); the correction feeds back into the smoothed state
    const margin = 22 * 3;
    let cx = x;
    let cy = y;
    for (let guard = 0; guard < 24; guard++) {
      const hw = W / (2 * z);
      const hh = H / (2 * z);
      for (const q of mustSee) {
        if (q.x < cx - hw + margin) cx = q.x - margin + hw;
        if (q.x > cx + hw - margin) cx = q.x + margin - hw;
        if (q.y < cy - hh + margin * 1.6) cy = q.y - margin * 1.6 + hh;
        if (q.y > cy + hh - margin * 1.6) cy = q.y + margin * 1.6 - hh;
      }
      cx = Math.max(hw, Math.min(W - hw, cx));
      cy = Math.max(hh, Math.min(H - hh, cy));
      const inside = mustSee.every((q) => q.x >= cx - hw + margin * 0.5 && q.x <= cx + hw - margin * 0.5 && q.y >= cy - hh + margin && q.y <= cy + hh - margin);
      if (inside || z <= 1.0001) break;
      z = Math.max(1, z * 0.97);
    }
    x = cx;
    y = cy;
    keys.push({ x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10, z: Math.round(z * 1e4) / 1e4 });
  });
  return keys;
}

const KEY_GAP = 10;
const KEY_MAX = 3;
const COMEBACK_LINES = ['WHAT A COMEBACK!', '{N} IS FLYING!', 'MOVING UP!'];
const LEAD_LINES = ['NEW LEADER!', '{N} TAKES THE LEAD!', '{N} GOES IN FRONT!'];

const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000];

interface Candidate {
  s: number;
  importance: number;
  /** variety key: the same key is not repeated within KEY_GAP s and at most KEY_MAX times */
  key?: string;
  a: Omit<Announcement, 's'>;
}

/** Announcements from real events, prioritised and spaced (no flood, nothing invented). */
function directAnnouncements(
  rec: Recording,
  c: CinemaSettings,
  caps: TemplateCapabilities,
  close: CloseFinish | null,
  tw: number,
  tm: TimeMap,
  seed: number,
  from = 0,
  to = Infinity,
  track = true,
  mute: ReadonlyArray<readonly [number, number]> = [],
): Announcement[] {
  const comps = rec.competitors;
  const name = (i: number | undefined) => (i !== undefined && comps[i] ? comps[i].name : '');
  const color = (i: number | undefined) => (i !== undefined && comps[i] ? comps[i].color : '#ffd166');
  const cands: Candidate[] = [];
  const start = rec.startTime;
  const playing = (t: number) => t >= Math.max(start + 1.5, from) && t <= to && (tw < 0 || t < tw - 0.05) && !mute.some(([a, b]) => t >= a && t <= b);
  for (const e of rec.events) {
    if (!playing(e.t)) continue;
    const i = e.comps?.[0];
    switch (e.type) {
      case 'lead-change':
        if (e.t < start + 2.5) break;
        cands.push({ s: e.t, importance: 6, key: 'lead', a: { dur: 1.4, text: 'NEW LEADER!', sub: `${name(i)} takes the lead`, color: color(i), kind: 'hype' } });
        break;
      case 'comeback':
        // only climbs into the top two are worth a headline, and not the opening shuffle
        if ((e.rank ?? 9) > 1 || e.t < start + 8) break;
        cands.push({ s: e.t, importance: 5, key: 'comeback', a: { dur: 1.6, text: 'COMEBACK', sub: `${name(i)} climbs to ${ORD[e.rank ?? 0]}`, color: color(i), kind: 'hype' } });
        break;
      case 'setback':
        cands.push({ s: e.t, importance: 4, key: 'setback', a: { dur: 1.3, text: `${upper(name(i))} IS IN TROUBLE!`, color: color(i), kind: 'info' } });
        break;
      case 'shortcut':
        cands.push({ s: e.t, importance: 4, key: 'shortcut', a: { dur: 1.3, text: 'SHORTCUT!', sub: `${name(i)} takes the portal`, color: color(i), kind: 'info' } });
        break;
      case 'milestone':
        // race progress: halfway is worth a headline (quarters count as moments, not announcements)
        if (e.label === 'quarter-2' && caps.kind === 'race')
          cands.push({ s: e.t, importance: 4, key: 'half', a: { dur: 1.3, text: 'HALFWAY THERE!', sub: `${name(i)} leads`, color: color(i), kind: 'info' } });
        else if (e.label?.startsWith('say:')) {
          // a headline the simulation wrote from a real event ("12 DOMINOES DOWN!", "NOW ×4 BALLS!")
          const [text, sub] = e.label.slice(4).split('|');
          const big = e.importance >= 7;
          cands.push({
            s: e.t,
            importance: e.importance,
            a: { dur: big ? 1.6 : 1.3, text, sub: sub || undefined, color: i !== undefined ? color(i) : big ? '#ff4d8d' : '#ffd166', kind: big ? 'hype' : 'milestone' },
          });
        }
        break;
      case 'boost':
        if (e.intensity >= 0.8) cands.push({ s: e.t, importance: 3, key: 'boost', a: { dur: 1.1, text: 'HUGE BOOST!', sub: name(i), color: color(i), kind: 'hype' } });
        break;
      default:
        break;
    }
  }
  // race-state announcements read from the recording
  if (caps.kind === 'race' && comps.length >= 2) {
    let stretchShown = false;
    let wideAt = -100;
    let catchShown = -100;
    for (const f of rec.frames) {
      if (!playing(f.t)) continue;
      const cs = compsAt(f);
      const lead = f.order[0];
      const second = f.order[1];
      const lp = cs[lead]?.p ?? 0;
      if (!stretchShown && lp >= FINAL_STRETCH && !(close?.detected && f.t >= tw - CLOSE_LEAD_IN - 1.5)) {
        stretchShown = true;
        cands.push({ s: f.t, importance: 7, a: { dur: 1.5, text: 'FINAL STRETCH!', sub: `${name(lead)} leads`, color: color(lead), kind: 'suspense' } });
      }
      if (second === undefined || cs[second]?.out) continue;
      const gap = lp - (cs[second]?.p ?? 0);
      if (gap > 0.05) wideAt = f.t;
      if (gap < 0.015 && f.t - wideAt < 4 && f.t - catchShown > 8 && lp > 0.25 && lp < FINAL_STRETCH) {
        catchShown = f.t;
        cands.push({ s: f.t, importance: 4, key: 'catch', a: { dur: 1.4, text: `${upper(name(second))} IS CATCHING UP!`, color: color(second), kind: 'suspense' } });
      }
    }
  }
  if (close?.detected) {
    const lead = close.leaders[0];
    cands.push({
      s: tw - CLOSE_LEAD_IN + 0.15,
      importance: 9,
      a: { dur: 1.7, text: close.way >= 3 ? 'TOO CLOSE TO CALL!' : pick(['NECK AND NECK!', 'FINAL SHOWDOWN!'], seed), sub: 'Who will win?', color: color(lead), kind: 'suspense' },
    });
    cands.push({ s: tw + 0.02, importance: 9, a: { dur: 1.6, text: 'PHOTO FINISH!', color: '#ffffff', kind: 'finish' } });
  }
  // milestones of the headline counter (objective templates)
  if (caps.milestones && rec.counterLabel) {
    let last = rec.frames[0]?.counter ?? 0;
    let best = last;
    for (const f of rec.frames) {
      if (f.t < start + 1 || (tw >= 0 && f.t > tw)) {
        last = f.counter;
        continue;
      }
      // each milestone once: a counter that drops and climbs again does not repeat the headline
      const hit = MILESTONES.filter((m) => last < m && f.counter >= m && m > best).pop();
      if (hit !== undefined) best = hit;
      if (hit !== undefined)
        cands.push({ s: f.t, importance: 4, a: { dur: 1.3, text: `${hit.toLocaleString('en-US')} ${upper(rec.counterLabel)}!`, color: '#ffd166', kind: 'milestone' } });
      last = f.counter;
    }
  }
  cands.sort((a, b) => a.s - b.s || b.importance - a.importance);
  const out: Announcement[] = [];
  let lastP = -100;
  let lastEnd = -100;
  const keyAt = new Map<string, number>();
  const keyCount = new Map<string, number>();
  for (const cd of cands) {
    if (!track && cd.key && ['lead', 'comeback', 'catch', 'half'].includes(cd.key)) continue;
    const p = tm.presAt(cd.s);
    const urgent = cd.importance >= 8;
    // big payoffs (importance 7: final stretch, a finale) need less clearance than routine messages
    if (!urgent && p - lastP < (cd.importance >= 7 ? Math.min(c.announceGap, 2) : c.announceGap)) continue;
    if (cd.key && !urgent) {
      if (p - (keyAt.get(cd.key) ?? -100) < KEY_GAP || (keyCount.get(cd.key) ?? 0) >= KEY_MAX) continue;
      const n = keyCount.get(cd.key) ?? 0;
      keyAt.set(cd.key, p);
      keyCount.set(cd.key, n + 1);
      if (cd.key === 'lead' && n > 0) {
        const who = upper(cd.a.sub?.split(' takes')[0] ?? '');
        cd.a = { ...cd.a, text: LEAD_LINES[(n + seed) % LEAD_LINES.length].replace('{N}', who) };
        if (cd.a.text === 'NEW LEADER!') cd.a = { ...cd.a, text: LEAD_LINES[(n + seed + 1) % LEAD_LINES.length].replace('{N}', who) };
        cd.a = { ...cd.a, sub: undefined }; // the name is in the headline
      }
      if (cd.key === 'comeback') {
        const who = upper(cd.a.sub?.split(' climbs')[0] ?? '');
        cd.a = { ...cd.a, text: COMEBACK_LINES[(n + seed) % COMEBACK_LINES.length].replace('{N}', who) };
      }
    }
    if (urgent && p < lastEnd - 0.3 && out.length && out[out.length - 1].kind !== 'suspense') {
      // a high-priority message replaces a lower one still on screen
      out[out.length - 1].dur = Math.max(0.4, p - tm.presAt(out[out.length - 1].s));
    }
    out.push({ s: cd.s, ...cd.a });
    lastP = p;
    lastEnd = p + cd.a.dur;
  }
  return out;
}

/** A tense moment before the result (leaders closest together), never the winner reveal. */
function thumbnailMoment(rec: Recording, tm: TimeMap, tw: number, start: number): number {
  const end = tw >= 0 ? tw - 1.2 : rec.seconds * 0.7;
  let best = -1;
  let bestScore = -Infinity;
  for (const f of rec.frames) {
    if (f.t < start + 3 || f.t > end) continue;
    const cs = compsAt(f);
    let score = 0;
    if (f.order.length >= 2 && cs.length >= 2) {
      const a = cs[f.order[0]];
      const b = cs[f.order[1]];
      if (a && b && !a.done && !b.done) score = -Math.abs(a.p - b.p) * 10 + a.p * 0.5;
    } else score = f.counter;
    if (score > bestScore) {
      bestScore = score;
      best = f.t;
    }
  }
  if (best < 0) best = tw >= 0 ? Math.max(start, tw * 0.6) : rec.seconds * 0.6;
  return Math.round(tm.presAt(best) * 100) / 100;
}
