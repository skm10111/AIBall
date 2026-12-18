import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Secure local storage for the Google refresh token.
 * - Windows: encrypted with DPAPI (CurrentUser scope) via PowerShell's ProtectedData — only this Windows
 *   user account on this machine can decrypt it.
 * - Other OSes: AES-256-GCM with a random key in a 0600 key file.
 * Stored outside the project folder (%APPDATA%\PhysicsStudio) so it can never be committed.
 */
export interface StoredTokens {
  refresh_token: string;
  access_token?: string;
  expiry?: number; // epoch ms
  scope?: string;
}

export function secretsDir(): string {
  const base = process.env.PHYSICS_STUDIO_SECRETS_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'PhysicsStudio');
  fs.mkdirSync(base, { recursive: true });
  return base;
}

const tokenFile = () => path.join(secretsDir(), 'google-token.dat');
const keyFile = () => path.join(secretsDir(), 'local.key');

const PS_PROTECT =
  "Add-Type -AssemblyName System.Security; $in=[Console]::In.ReadToEnd().Trim(); $b=[Convert]::FromBase64String($in); " +
  "$p=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($p)";
const PS_UNPROTECT =
  "Add-Type -AssemblyName System.Security; $in=[Console]::In.ReadToEnd().Trim(); $b=[Convert]::FromBase64String($in); " +
  "$p=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($p)";

function dpapi(script: string, inputB64: string): string | null {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    input: inputB64,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
  });
  if (r.status !== 0) return null;
  return r.stdout.trim();
}

function aesKey(): Buffer {
  const f = keyFile();
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32), { mode: 0o600 });
  return fs.readFileSync(f);
}

function dpapiAvailable(): boolean {
  return process.platform === 'win32' && process.env.PHYSICS_STUDIO_NO_DPAPI !== '1';
}

export function saveTokens(t: StoredTokens): void {
  const plain = Buffer.from(JSON.stringify(t), 'utf8');
  let out: string;
  if (dpapiAvailable()) {
    const enc = dpapi(PS_PROTECT, plain.toString('base64'));
    if (!enc) throw new Error('Could not encrypt the Google token with Windows DPAPI');
    out = `dpapi:${enc}`;
  } else {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', aesKey(), iv);
    const data = Buffer.concat([c.update(plain), c.final()]);
    out = `aes:${Buffer.concat([iv, c.getAuthTag(), data]).toString('base64')}`;
  }
  const f = tokenFile();
  fs.writeFileSync(`${f}.tmp`, out, { mode: 0o600 });
  fs.renameSync(`${f}.tmp`, f);
}

export function loadTokens(): StoredTokens | null {
  const f = tokenFile();
  if (!fs.existsSync(f)) return null;
  try {
    const raw = fs.readFileSync(f, 'utf8');
    let plain: Buffer;
    if (raw.startsWith('dpapi:')) {
      const dec = dpapi(PS_UNPROTECT, raw.slice(6));
      if (!dec) return null;
      plain = Buffer.from(dec, 'base64');
    } else if (raw.startsWith('aes:')) {
      const b = Buffer.from(raw.slice(4), 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', aesKey(), b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      plain = Buffer.concat([d.update(b.subarray(28)), d.final()]);
    } else return null;
    const t = JSON.parse(plain.toString('utf8')) as StoredTokens;
    return t.refresh_token ? t : null;
  } catch {
    return null;
  }
}

export function clearTokens(): void {
  fs.rmSync(tokenFile(), { force: true });
}
