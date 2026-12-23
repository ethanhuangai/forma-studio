import { NextRequest, NextResponse } from 'next/server';
import { listConversations, upsertConversation } from '@/lib/store';
import type { Conversation } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ conversations: listConversations() });
}

export async function POST(req: NextRequest) {
  let body: Partial<Conversation>;
  try {
    body = (await req.json()) as Partial<Conversation>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (!body || typeof body.id !== 'string' || !body.id.trim()) {
    return NextResponse.json({ error: 'Conversation id is required.' }, { status: 400 });
  }
  const saved = upsertConversation(body as Partial<Conversation> & { id: string });
  return NextResponse.json({ conversation: saved });
}
