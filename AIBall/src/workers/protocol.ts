import type { AspectRatio, TemplateId, TemplateSettings } from '../types/settings';
import type { SoundEvent } from '../types/simulation';

export type ToWorker =
  | {
      type: 'init';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      template: TemplateId;
      settings: TemplateSettings;
      aspect: AspectRatio;
      playing: boolean;
      duration: number;
      endAfterResult?: boolean;
    }
  | { type: 'update'; template: TemplateId; settings: TemplateSettings; aspect: AspectRatio; restart: boolean; duration: number; endAfterResult?: boolean }
  | { type: 'resize'; width: number; height: number }
  | { type: 'play'; playing: boolean }
  | { type: 'restart' };

export interface PreviewStats {
  time: number;
  balls: number;
  counterLabel: string;
  counterValue: number;
  fps: number;
  /** true if the machine can't keep up and the preview runs slower than real time */
  slow: boolean;
}

export type FromWorker = { type: 'stats'; stats: PreviewStats } | { type: 'sounds'; events: SoundEvent[] } | { type: 'error'; message: string };
