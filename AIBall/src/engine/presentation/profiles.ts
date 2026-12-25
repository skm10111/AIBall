import type { CinemaProfile, CinemaSettings, TemplateSettings } from '../../types/settings';

/**
 * Entertainment profiles. 'classic' reproduces the presentation of videos made before the cinematic
 * system (fixed camera, the templates' own slow-motion moments, full scoreboard, 3 s ending) and is what
 * settings without a `cinema` block resolve to, so older concepts and history records keep their look.
 */
export const CINEMA_PRESETS: Record<Exclude<CinemaProfile, 'custom'>, Omit<CinemaSettings, 'profile'>> = {
  classic: {
    introSeconds: 3,
    dynamicCamera: false,
    cameraTracking: 'group',
    zoomMin: 1,
    zoomMax: 1,
    cameraSmoothing: 0.5,
    finalStretchZoom: 1,
    closeFinishZoom: 1,
    slowMotion: true,
    slowCloseOnly: false,
    slowSpeed: 0.35,
    slowMaxSeconds: 2.5,
    closeSensitivity: 1,
    announcements: false,
    announceGap: 3,
    leaderboard: 'full',
    leaderHighlight: false,
    ballScale: 1,
    marble: false,
    speedTrails: false,
    celebrationSeconds: 3,
    engagementMessage: false,
    loopTransition: false,
  },
  cinematic: {
    introSeconds: 1.6,
    dynamicCamera: true,
    cameraTracking: 'group',
    zoomMin: 1,
    zoomMax: 1.45,
    cameraSmoothing: 0.45,
    finalStretchZoom: 1.55,
    closeFinishZoom: 1.9,
    slowMotion: true,
    slowCloseOnly: false,
    slowSpeed: 0.3,
    slowMaxSeconds: 3,
    closeSensitivity: 1,
    announcements: true,
    announceGap: 3,
    leaderboard: 'top3',
    leaderHighlight: true,
    ballScale: 1.28,
    marble: true,
    speedTrails: true,
    celebrationSeconds: 2.6,
    engagementMessage: true,
    loopTransition: true,
  },
  energy: {
    introSeconds: 1.5,
    dynamicCamera: true,
    cameraTracking: 'leader',
    zoomMin: 1.1,
    zoomMax: 1.5,
    cameraSmoothing: 0.3,
    finalStretchZoom: 1.6,
    closeFinishZoom: 2,
    slowMotion: true,
    slowCloseOnly: false,
    slowSpeed: 0.4,
    slowMaxSeconds: 2.5,
    closeSensitivity: 1.2,
    announcements: true,
    announceGap: 2.2,
    leaderboard: 'top3',
    leaderHighlight: true,
    ballScale: 1.3,
    marble: true,
    speedTrails: true,
    celebrationSeconds: 2,
    engagementMessage: true,
    loopTransition: true,
  },
  satisfying: {
    introSeconds: 2,
    dynamicCamera: true,
    cameraTracking: 'group',
    zoomMin: 1,
    zoomMax: 1.3,
    cameraSmoothing: 0.7,
    finalStretchZoom: 1.35,
    closeFinishZoom: 1.7,
    slowMotion: true,
    slowCloseOnly: false,
    slowSpeed: 0.3,
    slowMaxSeconds: 3.5,
    closeSensitivity: 1,
    announcements: true,
    announceGap: 5,
    leaderboard: 'full',
    leaderHighlight: true,
    ballScale: 1.2,
    marble: true,
    speedTrails: false,
    celebrationSeconds: 3,
    engagementMessage: true,
    loopTransition: true,
  },
  minimal: {
    introSeconds: 1.5,
    dynamicCamera: false,
    cameraTracking: 'group',
    zoomMin: 1,
    zoomMax: 1,
    cameraSmoothing: 0.5,
    finalStretchZoom: 1,
    closeFinishZoom: 1.3,
    slowMotion: true,
    slowCloseOnly: true,
    slowSpeed: 0.4,
    slowMaxSeconds: 2,
    closeSensitivity: 1,
    announcements: false,
    announceGap: 4,
    leaderboard: 'leader',
    leaderHighlight: false,
    ballScale: 1.1,
    marble: true,
    speedTrails: false,
    celebrationSeconds: 2,
    engagementMessage: false,
    loopTransition: false,
  },
};

export const PROFILE_NAMES: Record<CinemaProfile, string> = {
  classic: 'Classic (legacy look)',
  cinematic: 'Cinematic',
  energy: 'High energy',
  satisfying: 'Satisfying',
  minimal: 'Minimal',
  custom: 'Custom (edited)',
};

export function cinemaPreset(profile: Exclude<CinemaProfile, 'custom'>): CinemaSettings {
  return { profile, ...CINEMA_PRESETS[profile] };
}

/**
 * Complete cinema settings of a configuration. No block → classic (older saved settings, plans and
 * history records keep their original presentation). A partial block is completed from its profile.
 */
export function resolveCinema(settings: Pick<TemplateSettings, 'cinema'> | null | undefined): CinemaSettings {
  const c = settings?.cinema;
  if (!c) return cinemaPreset('classic');
  const base = c.profile && c.profile !== 'custom' ? CINEMA_PRESETS[c.profile] : CINEMA_PRESETS.cinematic;
  const out = { ...base, ...c, profile: c.profile ?? 'custom' } as CinemaSettings;
  // keep values inside their valid ranges whatever was stored
  out.introSeconds = clamp(out.introSeconds, 0.3, 5);
  out.zoomMin = clamp(out.zoomMin, 1, 2);
  out.zoomMax = clamp(Math.max(out.zoomMin, out.zoomMax), 1, 2);
  out.cameraSmoothing = clamp(out.cameraSmoothing, 0.1, 2);
  out.finalStretchZoom = clamp(out.finalStretchZoom, 1, 2);
  out.closeFinishZoom = clamp(out.closeFinishZoom, 1, 2.2);
  out.slowSpeed = clamp(out.slowSpeed, 0.2, 0.8);
  out.slowMaxSeconds = clamp(out.slowMaxSeconds, 0, 5);
  out.closeSensitivity = clamp(out.closeSensitivity, 0.5, 2);
  out.announceGap = clamp(out.announceGap, 1, 10);
  out.ballScale = clamp(out.ballScale, 1, 1.5);
  // up to 10 s: Smart Power Grid episodes end with victory, reaction and cliffhanger (the settings UI offers 1–5)
  out.celebrationSeconds = clamp(out.celebrationSeconds, 1, 15);
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
}
