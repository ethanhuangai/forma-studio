import { NextRequest, NextResponse } from 'next/server';
import { deleteSkill, readSkills, SkillError, updateSkill } from '@/lib/skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  let body: { name?: unknown; description?: unknown; instructions?: unknown };
  try {
    body = (await req.json()) as { name?: unknown; description?: unknown; instructions?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const skill = updateSkill(id, body);
    return NextResponse.json({ ok: true, skill, skills: readSkills() });
  } catch (err) {
    if (err instanceof SkillError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json({ ok: false, error: 'The skill could not be saved.' }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const ok = deleteSkill(id);
  if (!ok) return NextResponse.json({ ok: false, error: 'That skill was not found.' }, { status: 404 });
  return NextResponse.json({ ok: true, skills: readSkills() });
}
