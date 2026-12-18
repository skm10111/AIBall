import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { DEFAULT_EXPORT, defaultTemplateSettings } from '../settings/defaults';
import type { FieldGroup } from '../settings/schema';
import { TEMPLATE_IDS, type ExportSettings, type TemplateId, type TemplateSettings } from '../types/settings';
import { applyTheme } from '../engine/themes/themes';
import { cinemaPreset, resolveCinema } from '../engine/presentation/profiles';
import type { CinemaProfile } from '../types/settings';

type SettingsByTemplate = { [K in TemplateId]: TemplateSettings<K> };

export interface StudioState {
  template: TemplateId;
  settings: SettingsByTemplate;
  exportSettings: ExportSettings;
  /** bumping this restarts the preview simulation */
  restartToken: number;
  playing: boolean;
  selectTemplate: (t: TemplateId) => void;
  setField: (group: FieldGroup, key: string, value: unknown) => void;
  resetTemplate: (t?: TemplateId) => void;
  restart: () => void;
  setPlaying: (p: boolean) => void;
  newSimulation: () => void;
  /** loads a complete configuration (generated concept / history record) into the studio */
  loadConfiguration: (t: TemplateId, settings: TemplateSettings, exportSettings?: ExportSettings) => void;
}

function allDefaults(): SettingsByTemplate {
  return Object.fromEntries(TEMPLATE_IDS.map((t) => [t, defaultTemplateSettings(t)])) as unknown as SettingsByTemplate;
}

export const STORAGE_KEY = 'physics-studio-settings';
export const STORAGE_VERSION = 1;

/** Merge stored settings over defaults so new fields added in later versions get default values. */
export function mergePersisted(persisted: unknown, current: StudioState): StudioState {
  const p = (persisted ?? {}) as Partial<StudioState>;
  const settings = allDefaults();
  for (const t of TEMPLATE_IDS) {
    const s = p.settings?.[t] as Partial<TemplateSettings> | undefined;
    if (!s) continue;
    const d = settings[t] as TemplateSettings;
    d.params = { ...d.params, ...(s.params ?? {}) } as TemplateSettings['params'];
    d.appearance = { ...d.appearance, ...(s.appearance ?? {}) };
    d.overlay = { ...d.overlay, ...(s.overlay ?? {}) };
    d.audio = { ...d.audio, ...(s.audio ?? {}) };
    if (s.cinema) d.cinema = { ...d.cinema!, ...s.cinema };
  }
  return {
    ...current,
    template: p.template && TEMPLATE_IDS.includes(p.template) ? p.template : current.template,
    settings,
    exportSettings: { ...DEFAULT_EXPORT, ...(p.exportSettings ?? {}) },
  };
}

export function createStudioStore(storage?: StateStorage) {
  return create<StudioState>()(
    persist(
      (set, get) => ({
        template: 'ball-multiplier',
        settings: allDefaults(),
        exportSettings: { ...DEFAULT_EXPORT },
        restartToken: 0,
        playing: true,
        selectTemplate: (t) => set({ template: t, restartToken: get().restartToken + 1 }),
        setField: (group, key, value) => {
          if (group === 'export') {
            set({ exportSettings: { ...get().exportSettings, [key]: value } });
            return;
          }
          const t = get().template;
          const cur = get().settings[t] as TemplateSettings;
          if (group === 'cinema') {
            const base = resolveCinema(cur);
            // a profile writes its whole preset; editing any other value turns the profile into "custom"
            const cinema =
              key === 'profile'
                ? value === 'custom'
                  ? { ...base, profile: 'custom' as const }
                  : cinemaPreset(value as Exclude<CinemaProfile, 'custom'>)
                : { ...base, [key]: value, profile: 'custom' as const };
            set({ settings: { ...get().settings, [t]: { ...cur, cinema } } });
            return;
          }
          if (group === 'appearance' && key === 'theme') {
            // a theme writes a coordinated set of appearance + overlay values
            const themed = applyTheme(String(value), cur.appearance, cur.overlay);
            set({ settings: { ...get().settings, [t]: { ...cur, appearance: themed.appearance, overlay: themed.overlay } } });
            return;
          }
          const next = { ...cur, [group]: { ...cur[group], [key]: value } } as TemplateSettings;
          // editing a themed value turns the theme into "custom"
          if (group === 'appearance' && next.appearance.theme !== 'custom' && key !== 'objectStyle') next.appearance = { ...next.appearance, theme: 'custom' };
          set({ settings: { ...get().settings, [t]: next } });
        },
        resetTemplate: (t) => {
          const id = t ?? get().template;
          set({ settings: { ...get().settings, [id]: defaultTemplateSettings(id) }, restartToken: get().restartToken + 1 });
        },
        restart: () => set({ restartToken: get().restartToken + 1 }),
        setPlaying: (p) => set({ playing: p }),
        loadConfiguration: (t, settings, exportSettings) => {
          const base = defaultTemplateSettings(t) as TemplateSettings;
          const merged = {
            params: { ...base.params, ...settings.params },
            appearance: { ...base.appearance, ...settings.appearance },
            overlay: { ...base.overlay, ...settings.overlay },
            audio: { ...base.audio, ...settings.audio },
            // a stored configuration without a cinema block is a historical one: it stays classic
            cinema: settings.cinema ? { ...settings.cinema } : undefined,
          } as TemplateSettings;
          set({
            template: t,
            settings: { ...get().settings, [t]: merged },
            exportSettings: exportSettings ? { ...get().exportSettings, ...exportSettings } : get().exportSettings,
            restartToken: get().restartToken + 1,
            playing: true,
          });
        },
        newSimulation: () => {
          // new random seed for the current template → a fresh, different run with the same settings
          const t = get().template;
          const cur = get().settings[t] as TemplateSettings;
          const seed = Math.floor(Math.random() * 1_000_000);
          set({
            settings: { ...get().settings, [t]: { ...cur, params: { ...cur.params, seed } } },
            restartToken: get().restartToken + 1,
            playing: true,
          });
        },
      }),
      {
        name: STORAGE_KEY,
        version: STORAGE_VERSION,
        storage: createJSONStorage(() => storage ?? localStorage),
        partialize: (s) => ({ template: s.template, settings: s.settings, exportSettings: s.exportSettings }) as unknown as StudioState,
        merge: (persisted, current) => mergePersisted(persisted, current),
      },
    ),
  );
}

export const useStudioStore = createStudioStore();

export function currentSettings(s: StudioState): TemplateSettings {
  return s.settings[s.template] as TemplateSettings;
}
