import { NextRequest, NextResponse } from 'next/server';
import { createSkill, readSkills, SkillError } from '@/lib/skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ skills: readSkills() });
}

export async function POST(req: NextRequest) {
  let body: { name?: unknown; description?: unknown; instructions?: unknown };
  try {
    body = (await req.json()) as { name?: unknown; description?: unknown; instructions?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const skill = createSkill(body);
    return NextResponse.json({ ok: true, skill, skills: readSkills() });
  } catch (err) {
    if (err instanceof SkillError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json({ ok: false, error: 'The skill could not be saved.' }, { status: 500 });
  }
}
