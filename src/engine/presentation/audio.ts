import type { SoundEvent } from '../../types/simulation';
import type { Presenter } from './plan';

/** cue variants of the audio director (see synthCue) */
export const CUE = { roundIntro: 6, heartbeat: 8, whoosh: 9, victory: 10 } as const;

/**
 * Audio director. Simulation sounds carry simulation times; here they are placed on the video timeline
 * (so slow motion stays in sync), competing bounces are softened during a close finish, and the
 * presentation's own cues are added: a whoosh under announcements, a heartbeat building up to a close
 * finish and a victory sting when the winner crosses. Each sound is produced exactly once per event —
 * frames being rendered in any order or in parallel cannot repeat or drop one.
 */
export function presentSounds(simEvents: readonly SoundEvent[], pr: Presenter): SoundEvent[] {
  const plan = pr.plan;
  const close = plan.closeFinish?.detected ? plan.closeFinish : null;
  const out: SoundEvent[] = simEvents.map((e) => {
    const time = pr.presAt(e.time);
    let intensity = e.intensity;
    if (close && e.type === 'collision' && e.time >= close.t - 1.5 && e.time <= close.t + 0.3) intensity *= 0.5;
    return { ...e, time, intensity };
  });
  if (plan.cues) {
    for (const a of plan.announcements) {
      const t = pr.presAt(a.s);
      if (a.kind === 'finish') continue;
      out.push({ type: 'cue', time: t, intensity: a.kind === 'suspense' ? 0.7 : 0.5, variant: a.kind === 'suspense' ? CUE.roundIntro : CUE.whoosh });
    }
    if (close) {
      const p0 = pr.presAt(close.t - 1.5);
      const p1 = pr.presAt(close.t);
      for (let p = p0, k = 0; p < p1 - 0.2; p += 0.62, k++) {
        out.push({ type: 'cue', time: p, intensity: Math.min(0.95, 0.5 + k * 0.1), variant: CUE.heartbeat });
      }
    }
    if (plan.winner && plan.resultTime >= 0) out.push({ type: 'cue', time: pr.presAt(plan.resultTime) + 0.05, intensity: 0.75, variant: CUE.victory });
  }
  return out.sort((a, b) => a.time - b.time);
}
