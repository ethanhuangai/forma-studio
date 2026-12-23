import { NextResponse } from 'next/server';
import { getActiveKey, keyFingerprint } from '@/lib/keys';
import { getProvider } from '@/lib/providers';
import { errorToPayload } from '@/lib/provider-errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Checks the active key against the Gemini models endpoint.
// The key itself is never sent to the browser.
export async function GET() {
  const { key, source } = getActiveKey();
  if (!key) {
    return NextResponse.json({
      connected: false,
      source: null,
      keyHint: null,
      modelCount: 0,
      error: 'No API key found. Add API_KEY to the .env file in the project folder, or paste a key in Settings.',
    });
  }
  try {
    const models = await getProvider().listModels(key);
    return NextResponse.json({
      connected: true,
      source,
      keyHint: keyFingerprint(key),
      modelCount: models.length,
      error: null,
    });
  } catch (err) {
    const payload = errorToPayload(err);
    return NextResponse.json({
      connected: false,
      source,
      keyHint: keyFingerprint(key),
      modelCount: 0,
      error: payload.message,
      code: payload.code,
    });
  }
}
