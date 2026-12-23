import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Local usage log: data/usage.json
// Every entry comes from a real Gemini response (usageMetadata) or a real 429 error from the API.
// Nothing here is estimated.

export type UsageMode = 'chat' | 'code';

export interface UsageEntry {
  id: string;
  ts: number;
  model: string;
  mode: UsageMode;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface RateLimitEvent {
  id: string;
  ts: number;
  model: string;
  mode: UsageMode;
  status: number;
  /** The message Google sent with the 429 error. */
  message: string;
  retryDelay?: string;
  quotaId?: string;
  quotaValue?: string;
  quotaMetric?: string;
}

interface UsageDb {
  entries: UsageEntry[];
  rateLimits: RateLimitEvent[];
}

export interface UsageTotals {
  tokens: number;
  requests: number;
  promptTokens: number;
  outputTokens: number;
}

export interface UsageModelBreakdown {
  model: string;
  tokens: number;
  requests: number;
  share: number;
  lastUsed: number;
}

export interface UsageDay {
  date: string;
  label: string;
  weekday: string;
  tokens: number;
  requests: number;
}

export interface UsageSummary {
  generatedAt: number;
  today: UsageTotals;
  week: UsageTotals;
  month: UsageTotals;
  all: UsageTotals;
  byModel: UsageModelBreakdown[];
  daily: UsageDay[];
  recent: UsageEntry[];
  rateLimits: RateLimitEvent[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const USAGE_FILE = path.join(DATA_DIR, 'usage.json');
const MAX_ENTRIES = 5000;
const MAX_RATE_LIMITS = 20;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readDb(): UsageDb {
  try {
    if (!fs.existsSync(USAGE_FILE)) return { entries: [], rateLimits: [] };
    const raw = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')) as Partial<UsageDb>;
    const entries = Array.isArray(raw.entries)
      ? raw.entries.filter(
          (e): e is UsageEntry =>
            !!e && typeof e.ts === 'number' && typeof e.model === 'string' && typeof e.totalTokens === 'number',
        )
      : [];
    const rateLimits = Array.isArray(raw.rateLimits)
      ? raw.rateLimits.filter((r): r is RateLimitEvent => !!r && typeof r.ts === 'number' && typeof r.message === 'string')
      : [];
    return { entries, rateLimits };
  } catch {
    return { entries: [], rateLimits: [] };
  }
}

function writeDb(db: UsageDb): void {
  ensureDataDir();
  const tmp = `${USAGE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, USAGE_FILE);
}

function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function recordUsage(input: {
  model: string;
  mode: UsageMode;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}): UsageEntry | null {
  const promptTokens = toCount(input.promptTokens);
  const outputTokens = toCount(input.outputTokens);
  const totalTokens = toCount(input.totalTokens) || promptTokens + outputTokens;
  if (totalTokens <= 0) return null;
  const entry: UsageEntry = {
    id: crypto.randomUUID(),
    ts: Date.now(),
    model: input.model,
    mode: input.mode,
    promptTokens,
    outputTokens,
    totalTokens,
  };
  const db = readDb();
  db.entries.push(entry);
  if (db.entries.length > MAX_ENTRIES) db.entries = db.entries.slice(db.entries.length - MAX_ENTRIES);
  writeDb(db);
  return entry;
}

export function recordRateLimit(input: Omit<RateLimitEvent, 'id' | 'ts'> & { ts?: number }): RateLimitEvent {
  const event: RateLimitEvent = {
    id: crypto.randomUUID(),
    ts: input.ts ?? Date.now(),
    model: input.model,
    mode: input.mode,
    status: input.status,
    message: input.message,
    retryDelay: input.retryDelay,
    quotaId: input.quotaId,
    quotaValue: input.quotaValue,
    quotaMetric: input.quotaMetric,
  };
  const db = readDb();
  db.rateLimits.push(event);
  if (db.rateLimits.length > MAX_RATE_LIMITS) db.rateLimits = db.rateLimits.slice(db.rateLimits.length - MAX_RATE_LIMITS);
  writeDb(db);
  return event;
}

function emptyTotals(): UsageTotals {
  return { tokens: 0, requests: 0, promptTokens: 0, outputTokens: 0 };
}

function addTo(totals: UsageTotals, entry: UsageEntry): void {
  totals.tokens += entry.totalTokens;
  totals.requests += 1;
  totals.promptTokens += entry.promptTokens;
  totals.outputTokens += entry.outputTokens;
}

function localDateKey(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function summarizeUsage(now: number = Date.now()): UsageSummary {
  const db = readDb();

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayStartTs = todayStart.getTime();

  // Week starts on Monday at 00:00 local time.
  const mondayOffset = (new Date(now).getDay() + 6) % 7;
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - mondayOffset);
  const weekStartTs = weekStart.getTime();

  const monthDate = new Date(now);
  const monthStartTs = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).getTime();

  const today = emptyTotals();
  const week = emptyTotals();
  const month = emptyTotals();
  const all = emptyTotals();
  const modelMap = new Map<string, { tokens: number; requests: number; lastUsed: number }>();
  const dayMap = new Map<string, { tokens: number; requests: number }>();

  // Pre-fill the last 14 days so the chart has a fixed shape.
  const dayKeys: string[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(todayStart);
    d.setDate(d.getDate() - i);
    const key = localDateKey(d.getTime());
    dayKeys.push(key);
    dayMap.set(key, { tokens: 0, requests: 0 });
  }

  for (const entry of db.entries) {
    addTo(all, entry);
    if (entry.ts >= todayStartTs) addTo(today, entry);
    if (entry.ts >= weekStartTs) addTo(week, entry);
    if (entry.ts >= monthStartTs) addTo(month, entry);

    const m = modelMap.get(entry.model) ?? { tokens: 0, requests: 0, lastUsed: 0 };
    m.tokens += entry.totalTokens;
    m.requests += 1;
    m.lastUsed = Math.max(m.lastUsed, entry.ts);
    modelMap.set(entry.model, m);

    const key = localDateKey(entry.ts);
    const day = dayMap.get(key);
    if (day) {
      day.tokens += entry.totalTokens;
      day.requests += 1;
    }
  }

  const byModel: UsageModelBreakdown[] = [...modelMap.entries()]
    .map(([model, v]) => ({
      model,
      tokens: v.tokens,
      requests: v.requests,
      lastUsed: v.lastUsed,
      share: all.tokens > 0 ? v.tokens / all.tokens : 0,
    }))
    .sort((a, b) => b.tokens - a.tokens || a.model.localeCompare(b.model));

  const daily: UsageDay[] = dayKeys.map((key) => {
    const d = new Date(`${key}T00:00:00`);
    const value = dayMap.get(key) ?? { tokens: 0, requests: 0 };
    return {
      date: key,
      label: String(d.getDate()),
      weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
      tokens: value.tokens,
      requests: value.requests,
    };
  });

  const recent = [...db.entries].sort((a, b) => b.ts - a.ts).slice(0, 12);
  const rateLimits = [...db.rateLimits].sort((a, b) => b.ts - a.ts).slice(0, 10);

  return {
    generatedAt: now,
    today,
    week,
    month,
    all,
    byModel,
    daily,
    recent,
    rateLimits,
  };
}
