import type { AppearanceSettings, AudioSettings, ExportSettings, OverlaySettings, TemplateId, TemplateParamsMap, TemplateSettings } from '../types/settings';
import { TEMPLATE_IDS } from '../types/settings';
import { TEMPLATES } from '../templates/catalog';
import { cinemaPreset } from '../engine/presentation/profiles';

export const TEMPLATE_INFO = Object.fromEntries(
  TEMPLATE_IDS.map((id) => [id, { name: TEMPLATES[id].name, short: TEMPLATES[id].short, description: TEMPLATES[id].description, slug: id }]),
) as Record<TemplateId, { name: string; short: string; description: string; slug: string }>;

export const DEFAULT_PARAMS = Object.fromEntries(TEMPLATE_IDS.map((id) => [id, TEMPLATES[id].defaults])) as unknown as TemplateParamsMap;

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  background: '#0b0b14',
  gradientEnabled: true,
  gradientColor: '#1d1240',
  colorMode: 'random',
  ballColor: '#ff4d6d',
  palette: '#ff4d6d, #ffd166, #06d6a0, #118ab2, #9b5de5',
  boundaryColor: '#ffffff',
  glow: true,
  glowStrength: 0.8,
  trails: false,
  trailLength: 12,
  particles: true,
  theme: 'custom',
  objectStyle: 'glossy',
  arenaStyle: 'neon',
  celebration: 'confetti',
  hudStyle: 'pill',
};

export function defaultOverlay(t: TemplateId): OverlaySettings {
  const def = TEMPLATES[t];
  return {
    // no title in the video by default (type one in Text overlays if wanted)
    title: '',
    subtitle: '',
    fontFamily: 'Arial',
    fontSize: 64,
    textColor: '#ffffff',
    textPosition: 'top',
    showCounter: !!def.legacy,
    showTimer: false,
    showStats: false,
    watermarkText: '',
    watermarkImage: '',
    watermarkOpacity: 0.6,
    introText: '',
    showScoreboard: true,
    showResult: true,
    countdown: true,
    safeMargins: !def.legacy,
  };
}

export const DEFAULT_AUDIO: AudioSettings = {
  muted: false,
  masterVolume: 0.8,
  collisionVolume: 0.5,
  effectsVolume: 0.8,
  musicVolume: 0.5,
  collisionSounds: true,
  multiplySounds: true,
  escapeSounds: true,
  pressSounds: true,
  musicAsset: '',
  musicName: '',
  gameSounds: true,
  celebrationSounds: true,
  autoBalance: false,
};

export const DEFAULT_EXPORT: ExportSettings = {
  aspect: '9:16',
  resolution: 1080,
  fps: 60,
  duration: 60,
  quality: 'high',
  endAfterResult: true,
};

export function defaultTemplateSettings<T extends TemplateId>(t: T): TemplateSettings<T> {
  const def = TEMPLATES[t];
  return {
    params: { ...def.defaults } as TemplateParamsMap[T],
    appearance: { ...DEFAULT_APPEARANCE, ...(def.appearance ?? {}) },
    overlay: defaultOverlay(t),
    audio: { ...DEFAULT_AUDIO, autoBalance: !def.legacy },
    // new work starts cinematic; legacy templates keep the classic presentation
    cinema: cinemaPreset(def.legacy ? 'classic' : 'cinematic'),
  };
}
