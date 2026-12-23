import { NextResponse } from 'next/server';
import { summarizeUsage } from '@/lib/usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Real usage summary from data/usage.json. Counts come from Gemini usageMetadata
// and from real rate-limit errors returned by the API. The app does not know the
// key's tier, so it never shows tier limits it cannot confirm.
export async function GET() {
  return NextResponse.json(summarizeUsage());
}
