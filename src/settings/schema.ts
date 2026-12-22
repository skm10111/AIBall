import type { LegacyTemplateId, TemplateId } from '../types/settings';
import { isLegacyTemplate } from '../types/settings';
import { TEMPLATES } from '../templates/catalog';
import { THEMES } from '../engine/themes/themes';
import { OBJECTS } from '../engine/objects/objects';
import { PROFILE_NAMES } from '../engine/presentation/profiles';
import type { CinemaProfile } from '../types/settings';

export type SectionId =
  'physics' | 'balls' | 'environment' | 'template' | 'profile' | 'opening' | 'camera' | 'slowmo' | 'entertainment' | 'ending' | 'appearance' | 'overlay' | 'audio' | 'export';
export type FieldGroup = 'params' | 'appearance' | 'overlay' | 'audio' | 'cinema' | 'export';

export const SECTIONS: { id: SectionId; title: string }[] = [
  { id: 'physics', title: 'Physics' },
  { id: 'balls', title: 'Balls' },
  { id: 'environment', title: 'Environment' },
  { id: 'template', title: 'Template settings' },
  { id: 'profile', title: 'Video profile' },
  { id: 'opening', title: 'Opening' },
  { id: 'camera', title: 'Camera' },
  { id: 'slowmo', title: 'Slow motion' },
  { id: 'entertainment', title: 'Entertainment' },
  { id: 'ending', title: 'Ending' },
  { id: 'appearance', title: 'Appearance' },
  { id: 'overlay', title: 'Text overlays' },
  { id: 'audio', title: 'Audio' },
  { id: 'export', title: 'Video export' },
];

type Values = Record<string, unknown>;

interface BaseField {
  key: string;
  label: string;
  group: FieldGroup;
  section: SectionId;
  /** changing it restarts the preview simulation */
  restart?: boolean;
  help?: string;
  /** visible only if predicate on the field's own group values is true */
  showIf?: (v: Values) => boolean;
  /** only shown for V2 (rigid-body) templates */
  v2?: boolean;
}

export type FieldDef =
  | (BaseField & { type: 'number'; min: number; max: number; step: number; unit?: string })
  | (BaseField & { type: 'toggle' })
  | (BaseField & { type: 'select'; options: { value: string | number; label: string }[] })
  | (BaseField & { type: 'color' })
  | (BaseField & { type: 'text'; placeholder?: string; multiline?: boolean })
  | (BaseField & { type: 'seed' })
  | (BaseField & { type: 'asset'; accept: string; nameKey?: string });

const COMMON_PARAM_FIELDS: FieldDef[] = [
  { key: 'gravity', label: 'Gravity', group: 'params', section: 'physics', type: 'number', min: 0, max: 3000, step: 10, unit: 'px/s²' },
  { key: 'bounciness', label: 'Bounciness', group: 'params', section: 'physics', type: 'number', min: 0, max: 1.1, step: 0.01 },
  { key: 'airDrag', label: 'Air drag', group: 'params', section: 'physics', type: 'number', min: 0, max: 2, step: 0.01 },
  { key: 'ballCollisions', label: 'Ball-to-ball collisions', group: 'params', section: 'physics', type: 'toggle' },
  {
    key: 'seed',
    label: 'Random seed',
    group: 'params',
    section: 'physics',
    type: 'seed',
    restart: true,
    help: 'Same settings + same seed = identical video',
  },
  { key: 'initialBalls', label: 'Initial balls', group: 'params', section: 'balls', type: 'number', min: 1, max: 200, step: 1, restart: true },
  { key: 'ballRadius', label: 'Ball size (radius)', group: 'params', section: 'balls', type: 'number', min: 3, max: 80, step: 1, unit: 'px' },
  { key: 'ballSpeed', label: 'Initial ball speed', group: 'params', section: 'balls', type: 'number', min: 0, max: 3000, step: 10, unit: 'px/s', restart: true },
  { key: 'maxBalls', label: 'Maximum balls', group: 'params', section: 'balls', type: 'number', min: 1, max: 5000, step: 1 },
];

const TEMPLATE_FIELDS: Record<LegacyTemplateId, FieldDef[]> = {
  'ball-multiplier': [
    {
      key: 'boundaryShape',
      label: 'Boundary shape',
      group: 'params',
      section: 'environment',
      type: 'select',
      restart: true,
      options: [
        { value: 'circle', label: 'Circle' },
        { value: 'rectangle', label: 'Rectangle' },
      ],
    },
    { key: 'boundarySize', label: 'Boundary size', group: 'params', section: 'environment', type: 'number', min: 20, max: 100, step: 1, unit: '%', restart: true },
    { key: 'boundaryThickness', label: 'Boundary thickness', group: 'params', section: 'environment', type: 'number', min: 1, max: 40, step: 1, unit: 'px' },
    {
      key: 'multiplyOn',
      label: 'Multiply on',
      group: 'params',
      section: 'template',
      type: 'select',
      restart: true,
      options: [
        { value: 'wall', label: 'Wall collision' },
        { value: 'object', label: 'Multiplier object' },
      ],
    },
    { key: 'multiplyFactor', label: 'Multiplication factor', group: 'params', section: 'template', type: 'number', min: 1, max: 10, step: 1, unit: '×' },
    { key: 'cooldown', label: 'Multiplication cooldown', group: 'params', section: 'template', type: 'number', min: 0, max: 10, step: 0.1, unit: 's' },
    {
      key: 'objectRadius',
      label: 'Multiplier object size',
      group: 'params',
      section: 'template',
      type: 'number',
      min: 10,
      max: 250,
      step: 1,
      unit: 'px',
      showIf: (v) => v.multiplyOn === 'object',
    },
  ],
  'ball-escape': [
    { key: 'ringCount', label: 'Number of rings', group: 'params', section: 'environment', type: 'number', min: 1, max: 40, step: 1, restart: true },
    { key: 'innerRadius', label: 'Inner ring radius', group: 'params', section: 'environment', type: 'number', min: 40, max: 450, step: 1, unit: 'px', restart: true },
    { key: 'ringSpacing', label: 'Ring spacing', group: 'params', section: 'environment', type: 'number', min: 10, max: 200, step: 1, unit: 'px', restart: true },
    { key: 'ringThickness', label: 'Ring thickness', group: 'params', section: 'environment', type: 'number', min: 2, max: 40, step: 1, unit: 'px', restart: true },
    { key: 'gapSize', label: 'Opening size', group: 'params', section: 'template', type: 'number', min: 0, max: 180, step: 1, unit: '°' },
    { key: 'rotationSpeed', label: 'Rotation speed', group: 'params', section: 'template', type: 'number', min: 0, max: 720, step: 1, unit: '°/s' },
    {
      key: 'rotationDirection',
      label: 'Rotation direction',
      group: 'params',
      section: 'template',
      type: 'select',
      options: [
        { value: 'clockwise', label: 'Clockwise' },
        { value: 'anticlockwise', label: 'Anticlockwise' },
        { value: 'alternating', label: 'Alternating' },
      ],
    },
    { key: 'speedIncrement', label: 'Speed change per ring', group: 'params', section: 'template', type: 'number', min: -60, max: 60, step: 1, unit: '°/s' },
    {
      key: 'ringColorMode',
      label: 'Ring colours',
      group: 'params',
      section: 'template',
      type: 'select',
      options: [
        { value: 'rainbow', label: 'Rainbow' },
        { value: 'fixed', label: 'Single colour' },
      ],
    },
    { key: 'ringColor', label: 'Ring colour', group: 'params', section: 'template', type: 'color', showIf: (v) => v.ringColorMode === 'fixed' },
    { key: 'disappearOnEscape', label: 'Ring disappears when escaped', group: 'params', section: 'template', type: 'toggle' },
    { key: 'respawnOnEscape', label: 'Respawn escaped balls', group: 'params', section: 'template', type: 'toggle' },
    { key: 'regenerateRings', label: 'Rebuild rings when cleared', group: 'params', section: 'template', type: 'toggle' },
  ],
  'crush-double': [
    { key: 'containerWidth', label: 'Container width', group: 'params', section: 'environment', type: 'number', min: 30, max: 100, step: 1, unit: '%', restart: true },
    { key: 'containerHeight', label: 'Container height', group: 'params', section: 'environment', type: 'number', min: 30, max: 95, step: 1, unit: '%', restart: true },
    { key: 'multiplyFactor', label: 'Multiplication factor', group: 'params', section: 'template', type: 'number', min: 1, max: 6, step: 1, unit: '×' },
    { key: 'pressWidth', label: 'Press width', group: 'params', section: 'template', type: 'number', min: 10, max: 100, step: 1, unit: '%' },
    { key: 'pressSpeed', label: 'Press speed', group: 'params', section: 'template', type: 'number', min: 100, max: 4000, step: 10, unit: 'px/s', restart: true },
    { key: 'pressInterval', label: 'Press interval', group: 'params', section: 'template', type: 'number', min: 0.1, max: 10, step: 0.1, unit: 's', restart: true },
    { key: 'pressDistance', label: 'Press distance', group: 'params', section: 'template', type: 'number', min: 5, max: 95, step: 1, unit: '%', restart: true },
    {
      key: 'triggerMode',
      label: 'Trigger',
      group: 'params',
      section: 'template',
      type: 'select',
      options: [
        { value: 'squeeze', label: 'Squeezed (press + floor/ball)' },
        { value: 'contact', label: 'Any press contact' },
      ],
    },
    { key: 'pressColor', label: 'Press colour', group: 'params', section: 'template', type: 'color' },
  ],
};

const APPEARANCE_FIELDS: FieldDef[] = [
  {
    key: 'theme',
    label: 'Visual theme',
    group: 'appearance',
    section: 'appearance',
    type: 'select',
    help: 'Applies a coordinated palette, background and style',
    options: [{ value: 'custom', label: 'Custom (edited)' }, ...THEMES.map((t) => ({ value: t.id, label: t.name }))],
  },
  { key: 'background', label: 'Background', group: 'appearance', section: 'appearance', type: 'color' },
  { key: 'gradientEnabled', label: 'Background gradient', group: 'appearance', section: 'appearance', type: 'toggle' },
  { key: 'gradientColor', label: 'Gradient colour', group: 'appearance', section: 'appearance', type: 'color', showIf: (v) => !!v.gradientEnabled },
  {
    key: 'colorMode',
    label: 'Ball colours',
    group: 'appearance',
    section: 'appearance',
    type: 'select',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'fixed', label: 'Fixed colour' },
      { value: 'palette', label: 'Custom palette' },
    ],
  },
  { key: 'ballColor', label: 'Ball colour', group: 'appearance', section: 'appearance', type: 'color', showIf: (v) => v.colorMode === 'fixed' },
  {
    key: 'palette',
    label: 'Palette (hex, comma separated)',
    group: 'appearance',
    section: 'appearance',
    type: 'text',
    showIf: (v) => v.colorMode === 'palette',
  },
  { key: 'boundaryColor', label: 'Boundary colour', group: 'appearance', section: 'appearance', type: 'color' },
  { key: 'glow', label: 'Glow effects', group: 'appearance', section: 'appearance', type: 'toggle' },
  { key: 'glowStrength', label: 'Glow strength', group: 'appearance', section: 'appearance', type: 'number', min: 0.1, max: 2, step: 0.1, showIf: (v) => !!v.glow },
  { key: 'trails', label: 'Ball trails', group: 'appearance', section: 'appearance', type: 'toggle' },
  { key: 'trailLength', label: 'Trail length', group: 'appearance', section: 'appearance', type: 'number', min: 2, max: 40, step: 1, showIf: (v) => !!v.trails },
  { key: 'particles', label: 'Particle effects', group: 'appearance', section: 'appearance', type: 'toggle' },
  {
    key: 'objectStyle',
    label: 'Object style',
    group: 'appearance',
    section: 'appearance',
    type: 'select',
    v2: true,
    options: [
      { value: 'glossy', label: 'Glossy' },
      { value: 'gradient', label: 'Gradient' },
      { value: 'flat', label: 'Flat' },
      { value: 'outline', label: 'Outline' },
    ],
  },
  {
    key: 'arenaStyle',
    label: 'Arena style',
    group: 'appearance',
    section: 'appearance',
    type: 'select',
    v2: true,
    options: [
      { value: 'neon', label: 'Neon' },
      { value: 'solid', label: 'Solid' },
      { value: 'glass', label: 'Glass' },
      { value: 'metal', label: 'Metal' },
    ],
  },
  {
    key: 'celebration',
    label: 'Winner celebration',
    group: 'appearance',
    section: 'appearance',
    type: 'select',
    v2: true,
    options: [
      { value: 'confetti', label: 'Confetti' },
      { value: 'fireworks', label: 'Fireworks' },
      { value: 'sparkles', label: 'Sparkles' },
      { value: 'none', label: 'None' },
    ],
  },
  {
    key: 'hudStyle',
    label: 'Scoreboard style',
    group: 'appearance',
    section: 'appearance',
    type: 'select',
    v2: true,
    options: [
      { value: 'pill', label: 'Pills' },
      { value: 'bar', label: 'Bars' },
      { value: 'minimal', label: 'Minimal' },
    ],
  },
];

const OVERLAY_FIELDS: FieldDef[] = [
  { key: 'title', label: 'Title', group: 'overlay', section: 'overlay', type: 'text' },
  { key: 'subtitle', label: 'Subtitle', group: 'overlay', section: 'overlay', type: 'text' },
  {
    key: 'fontFamily',
    label: 'Font',
    group: 'overlay',
    section: 'overlay',
    type: 'select',
    options: ['Arial', 'Impact', 'Segoe UI', 'Verdana', 'Georgia', 'Trebuchet MS'].map((f) => ({ value: f, label: f })),
  },
  { key: 'fontSize', label: 'Font size', group: 'overlay', section: 'overlay', type: 'number', min: 16, max: 160, step: 1, unit: 'px' },
  { key: 'textColor', label: 'Text colour', group: 'overlay', section: 'overlay', type: 'color' },
  {
    key: 'textPosition',
    label: 'Text position',
    group: 'overlay',
    section: 'overlay',
    type: 'select',
    options: [
      { value: 'top', label: 'Top' },
      { value: 'center', label: 'Center' },
      { value: 'bottom', label: 'Bottom' },
    ],
  },
  { key: 'introText', label: 'Intro text (first seconds)', group: 'overlay', section: 'overlay', type: 'text', placeholder: 'Which ball will win?' },
  { key: 'showCounter', label: 'Show counter', group: 'overlay', section: 'overlay', type: 'toggle' },
  { key: 'showScoreboard', label: 'Show scoreboard', group: 'overlay', section: 'overlay', type: 'toggle', v2: true },
  { key: 'showResult', label: 'Show winner / result banner', group: 'overlay', section: 'overlay', type: 'toggle', v2: true },
  { key: 'countdown', label: 'Pick-one countdown (5 → 1) before competitions', group: 'overlay', section: 'overlay', type: 'toggle', v2: true },
  { key: 'safeMargins', label: 'Shorts / Reels safe margins', group: 'overlay', section: 'overlay', type: 'toggle' },
  { key: 'showTimer', label: 'Show timer', group: 'overlay', section: 'overlay', type: 'toggle' },
  { key: 'showStats', label: 'Show statistics', group: 'overlay', section: 'overlay', type: 'toggle' },
  { key: 'watermarkText', label: 'Watermark text (optional)', group: 'overlay', section: 'overlay', type: 'text', placeholder: '@yourchannel' },
  { key: 'watermarkImage', label: 'Watermark image (optional)', group: 'overlay', section: 'overlay', type: 'asset', accept: 'image/png,image/jpeg,image/webp' },
  { key: 'watermarkOpacity', label: 'Watermark opacity', group: 'overlay', section: 'overlay', type: 'number', min: 0.05, max: 1, step: 0.05 },
];

const AUDIO_FIELDS: FieldDef[] = [
  { key: 'muted', label: 'Mute all audio', group: 'audio', section: 'audio', type: 'toggle' },
  { key: 'masterVolume', label: 'Master volume', group: 'audio', section: 'audio', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'collisionVolume', label: 'Collision volume', group: 'audio', section: 'audio', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'effectsVolume', label: 'Effects volume', group: 'audio', section: 'audio', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'collisionSounds', label: 'Collision sounds', group: 'audio', section: 'audio', type: 'toggle' },
  { key: 'multiplySounds', label: 'Multiply / merge / split sounds', group: 'audio', section: 'audio', type: 'toggle' },
  { key: 'escapeSounds', label: 'Ring escape sounds', group: 'audio', section: 'audio', type: 'toggle' },
  { key: 'pressSounds', label: 'Press / impact / break sounds', group: 'audio', section: 'audio', type: 'toggle' },
  { key: 'gameSounds', label: 'Score, portal & elimination sounds', group: 'audio', section: 'audio', type: 'toggle', v2: true },
  { key: 'celebrationSounds', label: 'Winner celebration sound', group: 'audio', section: 'audio', type: 'toggle', v2: true },
  { key: 'autoBalance', label: 'Automatic loudness balancing', group: 'audio', section: 'audio', type: 'toggle' },
  { key: 'musicAsset', label: 'Background music (mp3/wav/ogg/m4a)', group: 'audio', section: 'audio', type: 'asset', accept: 'audio/*', nameKey: 'musicName' },
  { key: 'musicVolume', label: 'Music volume', group: 'audio', section: 'audio', type: 'number', min: 0, max: 1, step: 0.01 },
];

const EXPORT_FIELDS: FieldDef[] = [
  {
    key: 'aspect',
    label: 'Aspect ratio',
    group: 'export',
    section: 'export',
    type: 'select',
    restart: true,
    options: [
      { value: '9:16', label: '9:16 (Shorts / Reels)' },
      { value: '16:9', label: '16:9 (Landscape)' },
      { value: '1:1', label: '1:1 (Square)' },
    ],
  },
  {
    key: 'resolution',
    label: 'Resolution',
    group: 'export',
    section: 'export',
    type: 'select',
    options: [
      { value: 720, label: '720p (720 × 1280)' },
      { value: 1080, label: '1080p (1080 × 1920)' },
      { value: 1440, label: '1440p (1440 × 2560)' },
      { value: 2160, label: '4K (2160 × 3840)' },
    ],
  },
  {
    key: 'fps',
    label: 'Frame rate',
    group: 'export',
    section: 'export',
    type: 'select',
    options: [
      { value: 30, label: '30 FPS' },
      { value: 60, label: '60 FPS' },
    ],
  },
  { key: 'duration', label: 'Duration', group: 'export', section: 'export', type: 'number', min: 1, max: 600, step: 1, unit: 's' },
  { key: 'endAfterResult', label: 'End the video 3 s after the winner / result', group: 'export', section: 'export', type: 'toggle', v2: true },
  {
    key: 'quality',
    label: 'Quality',
    group: 'export',
    section: 'export',
    type: 'select',
    options: [
      { value: 'standard', label: 'Standard (smaller file)' },
      { value: 'high', label: 'High (recommended)' },
      { value: 'maximum', label: 'Maximum (large file, slow)' },
    ],
  },
];

const c = (f: Omit<FieldDef, 'group'> & Record<string, unknown>): FieldDef => ({ ...f, group: 'cinema', restart: true }) as FieldDef;
const on = (k: string) => (v: Values) => !!v[k];

/** Presentation ("cinema") settings: profile, opening, camera, slow motion, entertainment, ending. */
const CINEMA_FIELDS: FieldDef[] = [
  c({
    key: 'profile',
    label: 'Profile',
    section: 'profile',
    type: 'select',
    options: (Object.keys(PROFILE_NAMES) as CinemaProfile[]).map((k) => ({ value: k, label: PROFILE_NAMES[k] })),
    help: 'A profile sets every value below; changing one of them makes it Custom.',
  }),
  c({ key: 'introSeconds', label: 'Countdown / intro length', section: 'opening', type: 'number', min: 0.5, max: 5, step: 0.1, unit: 's' }),
  c({ key: 'dynamicCamera', label: 'Dynamic camera', section: 'camera', type: 'toggle' }),
  c({
    key: 'cameraTracking',
    label: 'Camera follows',
    section: 'camera',
    type: 'select',
    showIf: on('dynamicCamera'),
    options: [
      { value: 'group', label: 'The pack (leaders + chasers)' },
      { value: 'leader', label: 'The leader' },
    ],
  }),
  c({ key: 'zoomMax', label: 'Maximum zoom while racing', section: 'camera', type: 'number', min: 1, max: 1.6, step: 0.05, unit: '×', showIf: on('dynamicCamera') }),
  c({ key: 'cameraSmoothing', label: 'Camera smoothing', section: 'camera', type: 'number', min: 0.1, max: 1.5, step: 0.05, unit: 's', showIf: on('dynamicCamera') }),
  c({ key: 'finalStretchZoom', label: 'Final-stretch zoom', section: 'camera', type: 'number', min: 1, max: 2, step: 0.05, unit: '×', showIf: on('dynamicCamera') }),
  c({ key: 'closeFinishZoom', label: 'Close-finish zoom', section: 'camera', type: 'number', min: 1, max: 2, step: 0.05, unit: '×', showIf: on('dynamicCamera') }),
  c({ key: 'slowMotion', label: 'Slow motion at the finish', section: 'slowmo', type: 'toggle' }),
  c({ key: 'slowCloseOnly', label: 'Only for close finishes', section: 'slowmo', type: 'toggle', showIf: on('slowMotion') }),
  c({ key: 'slowSpeed', label: 'Slow-motion speed', section: 'slowmo', type: 'number', min: 0.25, max: 0.5, step: 0.01, unit: '×', showIf: on('slowMotion') }),
  c({ key: 'slowMaxSeconds', label: 'Maximum extra time', section: 'slowmo', type: 'number', min: 1, max: 4, step: 0.25, unit: 's', showIf: on('slowMotion') }),
  c({
    key: 'closeSensitivity',
    label: 'Close-finish sensitivity',
    section: 'slowmo',
    type: 'number',
    min: 0.5,
    max: 1.5,
    step: 0.05,
    help: 'Higher = a wider gap still counts as a close finish',
  }),
  c({ key: 'announcements', label: 'Event announcements', section: 'entertainment', type: 'toggle', help: 'NEW LEADER!, FINAL STRETCH!… — only from real events' }),
  c({
    key: 'announceGap',
    label: 'Minimum gap between announcements',
    section: 'entertainment',
    type: 'number',
    min: 1.5,
    max: 8,
    step: 0.5,
    unit: 's',
    showIf: on('announcements'),
  }),
  c({
    key: 'leaderboard',
    label: 'Leaderboard',
    section: 'entertainment',
    type: 'select',
    options: [
      { value: 'full', label: 'Full' },
      { value: 'top3', label: 'Top 3' },
      { value: 'leader', label: 'Leader only' },
      { value: 'hidden', label: 'Hidden' },
    ],
  }),
  c({ key: 'leaderHighlight', label: 'Highlight the leader', section: 'entertainment', type: 'toggle' }),
  c({
    key: 'ballScale',
    label: 'Racer size on screen',
    section: 'entertainment',
    type: 'number',
    min: 1,
    max: 1.6,
    step: 0.05,
    unit: '×',
    help: 'Visual only — physics is unchanged',
  }),
  c({ key: 'marble', label: 'Glossy marble look', section: 'entertainment', type: 'toggle' }),
  c({ key: 'speedTrails', label: 'Speed trails', section: 'entertainment', type: 'toggle' }),
  c({ key: 'celebrationSeconds', label: 'Winner celebration', section: 'ending', type: 'number', min: 1.5, max: 3.5, step: 0.1, unit: 's' }),
  c({ key: 'engagementMessage', label: 'Engagement line ("Did you pick …?")', section: 'ending', type: 'toggle' }),
  c({ key: 'loopTransition', label: 'Loop-friendly fade at the end', section: 'ending', type: 'toggle' }),
];

export const DURATION_PRESETS = [15, 30, 60, 90, 120, 125, 150, 180];

/** Common parameter fields of V2 templates (labels / ranges can be overridden per template). */
function v2CommonFields(template: TemplateId): FieldDef[] {
  const def = TEMPLATES[template];
  const base: FieldDef[] = [
    COMMON_PARAM_FIELDS[0],
    COMMON_PARAM_FIELDS[1],
    COMMON_PARAM_FIELDS[2],
    { key: 'friction', label: 'Friction', group: 'params', section: 'physics', type: 'number', min: 0, max: 1.5, step: 0.01 },
    COMMON_PARAM_FIELDS[4],
    {
      key: 'difficulty',
      label: 'Difficulty',
      group: 'params',
      section: 'physics',
      type: 'select',
      restart: true,
      options: [
        { value: 'easy', label: 'Easy' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard' },
      ],
    },
    {
      key: 'objectType',
      label: 'Object type',
      group: 'params',
      section: 'balls',
      type: 'select',
      restart: true,
      options: def.objectTypes.map((k) => ({ value: k, label: OBJECTS[k].name })),
    },
    { ...COMMON_PARAM_FIELDS[5], label: 'Objects' },
    { ...COMMON_PARAM_FIELDS[6], label: 'Object size (radius)', restart: true },
    { ...COMMON_PARAM_FIELDS[7], label: 'Object speed' },
    { ...(COMMON_PARAM_FIELDS[8] as Extract<FieldDef, { type: 'number' }>), label: 'Maximum objects', max: def.limits.maxObjects },
  ];
  const out: FieldDef[] = [];
  for (const f of base) {
    const o = def.common?.[f.key];
    if (o?.hidden) continue;
    if (!o) {
      out.push(f);
      continue;
    }
    const g = { ...f, label: o.label ?? f.label, section: o.section ?? f.section } as FieldDef;
    if (g.type === 'number') {
      if (o.min !== undefined) g.min = o.min;
      if (o.max !== undefined) g.max = o.max;
    }
    out.push(g);
  }
  return out;
}

export function fieldsFor(template: TemplateId): FieldDef[] {
  if (isLegacyTemplate(template)) {
    return [...COMMON_PARAM_FIELDS, ...TEMPLATE_FIELDS[template], ...[...APPEARANCE_FIELDS, ...OVERLAY_FIELDS, ...AUDIO_FIELDS].filter((f) => !f.v2), ...EXPORT_FIELDS];
  }
  return [...v2CommonFields(template), ...TEMPLATES[template].fields, ...CINEMA_FIELDS, ...APPEARANCE_FIELDS, ...OVERLAY_FIELDS, ...AUDIO_FIELDS, ...EXPORT_FIELDS];
}

/** Keys of params that require restarting the simulation when changed. */
export function restartKeys(template: TemplateId): Set<string> {
  return new Set(
    fieldsFor(template)
      .filter((f) => f.restart && f.group === 'params')
      .map((f) => f.key),
  );
}
