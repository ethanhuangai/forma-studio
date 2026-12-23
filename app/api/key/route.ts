import { NextRequest, NextResponse } from 'next/server';
import { clearLocalKey, getActiveKey, isPlausibleKey, keyFingerprint, saveLocalKey } from '@/lib/keys';
import { getProvider } from '@/lib/providers';
import { errorToPayload } from '@/lib/provider-errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Save a key on this computer. The key is checked against the Gemini API first
// and then stored server-side in data/secrets.json (gitignored). It is never returned.
export async function PUT(req: NextRequest) {
  let key = '';
  try {
    const body = (await req.json()) as { key?: unknown };
    key = typeof body.key === 'string' ? body.key.trim() : '';
  } catch {
    return NextResponse.json({ ok: false, error: 'Send a JSON body with a key.' }, { status: 400 });
  }
  if (!isPlausibleKey(key)) {
    return NextResponse.json(
      { ok: false, error: 'That does not look like an API key. Paste the full key from Google AI Studio.' },
      { status: 400 },
    );
  }
  try {
    const models = await getProvider().listModels(key);
    saveLocalKey(key);
    return NextResponse.json({
      ok: true,
      source: 'local',
      keyHint: keyFingerprint(key),
      modelCount: models.length,
    });
  } catch (err) {
    const payload = errorToPayload(err);
    return NextResponse.json({ ok: false, error: payload.message, code: payload.code }, { status: 400 });
  }
}

// Remove the saved key. The app falls back to the key in .env, if there is one.
export async function DELETE() {
  clearLocalKey();
  const { key, source } = getActiveKey();
  return NextResponse.json({
    ok: true,
    source,
    keyHint: key ? keyFingerprint(key) : null,
  });
}
