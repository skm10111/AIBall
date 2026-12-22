/** Render settings for a Smart Power Grid episode (shared by the server, the worker and the tests). */
import { cinemaPreset } from '../../engine/presentation/profiles';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../../settings/defaults';
import type { AspectRatio, ExportSettings, TemplateSettings } from '../../types/settings';
import type { SmartEpisodeSpec } from '../types';

/** the ending: victory 2.6 s, reaction 2.8 s, cliffhanger 3 s */
export const SMART_ENDING_SECONDS = 8.4;
/** course + countdown + calculation + ending, without the opening (the race lands at 45–60 s) */
export const SMART_RACE_SECONDS = 73;
export const SMART_SKILL_TARGET = 5;

export function episodeSettings(spec: SmartEpisodeSpec, seed: number): TemplateSettings<'power-quest'> {
  const st = defaultTemplateSettings('power-quest');
  st.params = {
    ...st.params,
    seed,
    initialBalls: 4,
    skillTarget: SMART_SKILL_TARGET,
    sceneLocation: 'starting-line',
    sceneTitle: '',
    sceneLines: '',
    smart: spec,
  };
  st.cinema = { ...cinemaPreset('energy'), celebrationSeconds: SMART_ENDING_SECONDS, engagementMessage: false };
  st.overlay = { ...st.overlay, title: '', subtitle: '', introText: '', showResult: false, countdown: true };
  return st;
}

/** export duration: the opening plus the race (the video ends one ending after the result) */
export function episodeDuration(openingSeconds: number): number {
  return Math.ceil(openingSeconds + SMART_RACE_SECONDS);
}

export function episodeExport(aspect: AspectRatio, duration: number): ExportSettings {
  return { ...DEFAULT_EXPORT, aspect, duration, fps: 60, resolution: 1080, quality: 'high', endAfterResult: true };
}
