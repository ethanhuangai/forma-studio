import { NextRequest, NextResponse } from 'next/server';
import { CODE_COMING_SOON_MESSAGE, CODE_MODE_ENABLED } from '@/lib/features';
import { APPROVAL_TOOLS, describeCall, executeTool, validateWorkspace, WorkspaceError } from '@/lib/workspace';
import type { Step } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

interface ToolBody {
  workspace?: string;
  call?: { id?: string; name?: string; args?: Record<string, unknown> };
}

// Runs one tool call that the user approved in Code mode.
export async function POST(req: NextRequest) {
  // Code mode is off for now. Flip CODE_MODE_ENABLED in lib/features.ts to turn it back on.
  if (!CODE_MODE_ENABLED) {
    return NextResponse.json({ ok: false, error: CODE_COMING_SOON_MESSAGE, code: 'CODE_COMING_SOON' }, { status: 503 });
  }

  let body: ToolBody;
  try {
    body = (await req.json()) as ToolBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const name = body.call?.name;
  if (typeof name !== 'string' || !APPROVAL_TOOLS.has(name)) {
    return NextResponse.json({ ok: false, error: 'This tool is not allowed from this endpoint.' }, { status: 400 });
  }
  if (!body.call || typeof body.call.id !== 'string') {
    return NextResponse.json({ ok: false, error: 'Missing tool call id.' }, { status: 400 });
  }

  let root: string;
  try {
    root = validateWorkspace(typeof body.workspace === 'string' ? body.workspace : '');
  } catch (err) {
    const message = err instanceof WorkspaceError ? err.message : 'Invalid workspace.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }

  const args = body.call.args ?? {};
  const described = describeCall({ id: body.call.id, name, args });
  const result = await executeTool(root, name, args, req.signal);

  const step: Step = {
    id: body.call.id,
    kind: described.kind,
    title: described.title,
    detail: described.detail,
    output: result.output,
    status: result.ok ? 'ok' : 'error',
  };

  return NextResponse.json({ ok: result.ok, result, step });
}
