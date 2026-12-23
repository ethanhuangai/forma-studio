import fs from 'node:fs';
import path from 'node:path';

// Server-only. The API key never leaves the server process except in the
// x-goog-api-key header sent to the Gemini API.

export type KeySource = 'env' | 'local' | null;

const DATA_DIR = path.join(process.cwd(), 'data');
const SECRETS_FILE = path.join(DATA_DIR, 'secrets.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readLocalKey(): string | null {
  try {
    if (!fs.existsSync(SECRETS_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')) as { geminiKey?: unknown };
    if (typeof raw.geminiKey === 'string' && raw.geminiKey.trim()) return raw.geminiKey.trim();
    return null;
  } catch {
    return null;
  }
}

function readEnvKey(): string | null {
  const key = process.env.API_KEY;
  if (typeof key === 'string' && key.trim()) return key.trim();
  return null;
}

/** A key saved in Settings on this PC wins over the .env key. */
export function getActiveKey(): { key: string | null; source: KeySource } {
  const local = readLocalKey();
  if (local) return { key: local, source: 'local' };
  const env = readEnvKey();
  if (env) return { key: env, source: 'env' };
  return { key: null, source: null };
}

export function saveLocalKey(key: string): void {
  ensureDataDir();
  const tmp = `${SECRETS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ geminiKey: key.trim() }, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, SECRETS_FILE);
}

export function clearLocalKey(): void {
  try {
    if (fs.existsSync(SECRETS_FILE)) fs.unlinkSync(SECRETS_FILE);
  } catch {
    // ignore
  }
}

export function isPlausibleKey(key: string): boolean {
  return key.length >= 10 && !/\s/.test(key);
}

export function keyFingerprint(key: string): string {
  // Only a short tail hint is ever shown in the UI, never the full key.
  return `…${key.slice(-4)}`;
}
