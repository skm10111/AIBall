import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StateStorage } from 'zustand/middleware';
import { createStudioStore, currentSettings, STORAGE_KEY } from '../src/store/useStudioStore';
import { DEFAULT_PARAMS } from '../src/settings/defaults';
import { loadConfig, resetConfigCache, saveConfig } from '../server/config/config';
import { clearTokens, loadTokens, saveTokens, secretsDir } from '../server/google-drive/tokenStore';

function memoryStorage(): StateStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('settings persistence (localStorage via zustand persist)', () => {
  it('remembers last template, template settings, appearance, audio and export settings', () => {
    const storage = memoryStorage();
    const a = createStudioStore(storage);
    a.getState().selectTemplate('ball-escape');
    a.getState().setField('params', 'ringCount', 20);
    a.getState().setField('appearance', 'background', '#123456');
    a.getState().setField('audio', 'masterVolume', 0.3);
    a.getState().setField('overlay', 'title', 'Hello');
    a.getState().setField('export', 'fps', 30);
    a.getState().setField('export', 'duration', 15);
    expect(storage.data.has(STORAGE_KEY)).toBe(true);

    const b = createStudioStore(storage); // simulates reopening the app
    const s = b.getState();
    expect(s.template).toBe('ball-escape');
    const cur = currentSettings(s);
    expect((cur.params as { ringCount: number }).ringCount).toBe(20);
    expect(cur.appearance.background).toBe('#123456');
    expect(cur.audio.masterVolume).toBe(0.3);
    expect(cur.overlay.title).toBe('Hello');
    expect(s.exportSettings.fps).toBe(30);
    expect(s.exportSettings.duration).toBe(15);
    // other templates untouched
    expect(s.settings['ball-multiplier'].params).toEqual(DEFAULT_PARAMS['ball-multiplier']);
  });

  it('fills in defaults for fields missing from older saved data', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ state: { template: 'crush-double', settings: { 'crush-double': { params: { pressSpeed: 2000 } } } }, version: 1 }));
    const s = createStudioStore(storage).getState();
    expect(s.template).toBe('crush-double');
    expect(s.settings['crush-double'].params.pressSpeed).toBe(2000);
    expect(s.settings['crush-double'].params.pressInterval).toBe(DEFAULT_PARAMS['crush-double'].pressInterval);
    expect(s.exportSettings.resolution).toBe(1080);
  });

  it('ignores corrupt saved data', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    const s = createStudioStore(storage).getState();
    expect(s.template).toBe('ball-multiplier');
  });

  it('reset to defaults restores one template only', () => {
    const store = createStudioStore(memoryStorage());
    store.getState().setField('params', 'gravity', 1);
    store.getState().selectTemplate('crush-double');
    store.getState().setField('params', 'gravity', 2);
    store.getState().resetTemplate();
    expect(store.getState().settings['crush-double'].params.gravity).toBe(DEFAULT_PARAMS['crush-double'].gravity);
    expect(store.getState().settings['ball-multiplier'].params.gravity).toBe(1);
  });

  it('server config remembers output folder, auto-upload and Drive folder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-out-'));
    saveConfig({ outputDir: dir, autoUpload: true, driveFolderId: 'abc', driveFolderName: 'Shorts' });
    resetConfigCache();
    const c = loadConfig();
    expect(c.outputDir).toBe(path.resolve(dir));
    expect(c.autoUpload).toBe(true);
    expect(c.driveFolderId).toBe('abc');
    expect(c.driveFolderName).toBe('Shorts');
    saveConfig({ autoUpload: false, driveFolderId: '', driveFolderName: '' });
  });
});

describe('secure Google token storage', () => {
  it('stores tokens encrypted (DPAPI on Windows) and reads them back', () => {
    const secret = `1//refresh-${Date.now()}-secret`;
    saveTokens({ refresh_token: secret, access_token: 'ya29.access', expiry: 123 });
    const file = path.join(secretsDir(), 'google-token.dat');
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain(secret);
    expect(raw).not.toContain('ya29');
    if (process.platform === 'win32') expect(raw.startsWith('dpapi:')).toBe(true);
    expect(loadTokens()).toEqual({ refresh_token: secret, access_token: 'ya29.access', expiry: 123 });
    clearTokens();
    expect(loadTokens()).toBeNull();
  });

  it('stores tokens outside the project folder', () => {
    expect(path.resolve(secretsDir()).startsWith(path.resolve(process.cwd()))).toBe(false);
  });
});
