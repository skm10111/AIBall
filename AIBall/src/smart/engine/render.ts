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
/** the same in the quick format: a shorter course */
export const QUICK_RACE_SECONDS = 53;
/** the ending when a bet is paid on stage */
export const BET_ENDING_SECONDS = 13.8;
/** the sprint: course, calculation and ending */
export const SPRINT_RACE_SECONDS = 44;
export const SPRINT_ENDING_SECONDS = 9;
/** the pure race: room for the course, the calculation and the celebration (the video ends with the celebration) */
export const PURE_RACE_SECONDS = 86;
export const PURE_ENDING_SECONDS = 2;
export const SMART_SKILL_TARGET = 5;

/** GO comes at once: the video never stops for a countdown */
const SPRINT_INTRO = 0.3;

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
  st.cinema = {
    ...cinemaPreset('energy'),
    celebrationSeconds: spec.pure ? PURE_ENDING_SECONDS : spec.sprint ? SPRINT_ENDING_SECONDS : spec.bet ? BET_ENDING_SECONDS : SMART_ENDING_SECONDS,
    engagementMessage: false,
    ...(spec.sprint ? { introSeconds: SPRINT_INTRO } : {}),
  };
  st.overlay = { ...st.overlay, title: '', subtitle: '', introText: '', showResult: false, countdown: true };
  return st;
}

/** export duration: the opening (if told), the race and its break (the video ends one ending after the result) */
export function episodeDuration(openingSeconds: number, format: EpisodeFormat = CLASSIC_FORMAT, sprint = false): number {
  if (sprint) return SPRINT_RACE_SECONDS;
  return Math.ceil((format.startStory ? openingSeconds : 0) + (format.quickPace === false ? SMART_RACE_SECONDS : QUICK_RACE_SECONDS) + (format.midStory ? BREAK_SECONDS : 0));
}

export function episodeExport(aspect: AspectRatio, duration: number): ExportSettings {
  return { ...DEFAULT_EXPORT, aspect, duration, fps: 60, resolution: 1080, quality: 'high', endAfterResult: true };
}
