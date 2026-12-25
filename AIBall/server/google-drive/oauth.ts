import crypto from 'node:crypto';
import { clearTokens, loadTokens, saveTokens, type StoredTokens } from './tokenStore';

/**
 * OAuth 2.0 for installed apps (loopback redirect + PKCE). Only the minimal `drive.file` scope is
 * requested: the app can only see / create files and folders it created itself.
 * Client secret and tokens never leave the Node server.
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export function oauthConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

const pending = new Map<string, { verifier: string; redirectUri: string; expires: number }>();

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function buildAuthUrl(redirectUri: string): string {
  if (!oauthConfigured()) throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set in .env');
  const state = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const now = Date.now();
  for (const [k, v] of pending) if (v.expires < now) pending.delete(k);
  pending.set(state, { verifier, redirectUri, expires: now + 10 * 60 * 1000 });
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${AUTH_URL}?${q.toString()}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export async function handleCallback(code: string, state: string): Promise<void> {
  const p = pending.get(state);
  pending.delete(state);
  if (!p || p.expires < Date.now()) throw new Error('Authorization expired or invalid state. Please try connecting again.');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: p.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: p.verifier,
    }),
  });
  const j = (await res.json()) as TokenResponse;
  if (!res.ok || !j.access_token) throw new Error(`Token exchange failed: ${j.error_description || j.error || res.status}`);
  const existing = loadTokens();
  const refresh = j.refresh_token || existing?.refresh_token;
  if (!refresh) throw new Error('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.');
  saveTokens({ refresh_token: refresh, access_token: j.access_token, expiry: Date.now() + j.expires_in * 1000, scope: j.scope });
}

export class AuthError extends Error {}

let refreshing: Promise<string> | null = null;

/** Returns a valid access token, refreshing it when expired (or when `force` after a 401). */
export async function getAccessToken(force = false): Promise<string> {
  const t = loadTokens();
  if (!t) throw new AuthError('Google Drive is not connected');
  if (!force && t.access_token && t.expiry && t.expiry - 60_000 > Date.now()) return t.access_token;
  if (!refreshing) {
    refreshing = refresh(t).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function refresh(t: StoredTokens): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      refresh_token: t.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const j = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !j.access_token) {
    if (j.error === 'invalid_grant') {
      clearTokens();
      throw new AuthError('Google authorization was revoked or expired. Please connect Google Drive again.');
    }
    throw new Error(`Token refresh failed: ${j.error_description || j.error || res.status}`);
  }
  saveTokens({ ...t, access_token: j.access_token, expiry: Date.now() + j.expires_in * 1000 });
  return j.access_token;
}

export async function disconnect(): Promise<void> {
  const t = loadTokens();
  clearTokens();
  if (t?.refresh_token) {
    await fetch(`${REVOKE_URL}?token=${encodeURIComponent(t.refresh_token)}`, { method: 'POST' }).catch(() => undefined);
  }
}

export function isConnected(): boolean {
  return !!loadTokens();
}
