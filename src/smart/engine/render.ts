/** Render settings for a Smart Power Grid episode (shared by the server, the worker and the tests). */
import { cinemaPreset } from '../../engine/presentation/profiles';
import { defaultTemplateSettings, DEFAULT_EXPORT } from '../../settings/defaults';
import type { AspectRatio, ExportSettings, TemplateSettings } from '../../types/settings';
import { CLASSIC_FORMAT, type EpisodeFormat, type SmartEpisodeSpec } from '../types';
import { BREAK_SECONDS } from './breakTiming';

/** the ending: victory, reaction (two lines), cliffhanger; the scenes share it by the length of their lines */
export const SMART_ENDING_SECONDS = 9.6;
/** course + countdown + calculation + ending, without the opening (the race lands at 45–60 s) */
export const SMART_RACE_SECONDS = 74;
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

/** export duration: the opening (if told), the race and its break (the video ends one ending after the result) */
export function episodeDuration(openingSeconds: number, format: EpisodeFormat = CLASSIC_FORMAT): number {
  return Math.ceil((format.startStory ? openingSeconds : 0) + SMART_RACE_SECONDS + (format.midStory ? BREAK_SECONDS : 0));
}

export function episodeExport(aspect: AspectRatio, duration: number): ExportSettings {
  return { ...DEFAULT_EXPORT, aspect, duration, fps: 60, resolution: 1080, quality: 'high', endAfterResult: true };
}
