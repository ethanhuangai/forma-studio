import fs from 'node:fs';
import path from 'node:path';
import type { Conversation, ConversationSummary } from '@/lib/types';

// Local JSON store on disk: data/conversations.json

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'conversations.json');

interface DbShape {
  conversations: Conversation[];
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readDb(): DbShape {
  try {
    if (!fs.existsSync(DB_FILE)) return { conversations: [] };
    const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as Partial<DbShape>;
    if (!raw || !Array.isArray(raw.conversations)) return { conversations: [] };
    return { conversations: raw.conversations };
  } catch {
    return { conversations: [] };
  }
}

function writeDb(db: DbShape): void {
  ensureDataDir();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

export function listConversations(): ConversationSummary[] {
  const db = readDb();
  return db.conversations
    .map((c) => {
      const last = c.messages[c.messages.length - 1];
      const preview = last && 'content' in last ? String(last.content || '').slice(0, 120) : '';
      // All message text, so Recents can search inside chats without loading each one.
      const searchText = c.messages
        .map((m) => ('content' in m ? String(m.content || '') : ''))
        .filter((t) => t.trim().length > 0)
        .join('\n')
        .slice(0, 200000);
      return {
        id: c.id,
        title: c.title || 'Untitled',
        mode: c.mode,
        model: c.model,
        updatedAt: c.updatedAt,
        preview,
        searchText,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getConversation(id: string): Conversation | null {
  return readDb().conversations.find((c) => c.id === id) ?? null;
}

export function upsertConversation(input: Partial<Conversation> & { id: string }): Conversation {
  const db = readDb();
  const now = Date.now();
  const index = db.conversations.findIndex((c) => c.id === input.id);
  const existing = index >= 0 ? db.conversations[index] : null;
  const next: Conversation = {
    id: input.id,
    title: (input.title ?? existing?.title ?? 'Untitled').slice(0, 200),
    mode: input.mode ?? existing?.mode ?? 'chat',
    model: input.model ?? existing?.model ?? '',
    workspace: input.workspace ?? existing?.workspace,
    messages: (input.messages ?? existing?.messages ?? []) as Conversation['messages'],
    contents: input.contents ?? existing?.contents,
    createdAt: existing?.createdAt ?? input.createdAt ?? now,
    updatedAt: now,
  };
  if (index >= 0) db.conversations[index] = next;
  else db.conversations.push(next);
  writeDb(db);
  return next;
}

export function renameConversation(id: string, title: string): Conversation | null {
  const db = readDb();
  const conv = db.conversations.find((c) => c.id === id);
  if (!conv) return null;
  conv.title = title.trim().slice(0, 200) || 'Untitled';
  conv.updatedAt = Date.now();
  writeDb(db);
  return conv;
}

export function deleteConversation(id: string): boolean {
  const db = readDb();
  const before = db.conversations.length;
  db.conversations = db.conversations.filter((c) => c.id !== id);
  if (db.conversations.length === before) return false;
  writeDb(db);
  return true;
}
