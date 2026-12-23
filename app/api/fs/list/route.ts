import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CODE_COMING_SOON_MESSAGE, CODE_MODE_ENABLED } from '@/lib/features';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Entry {
  name: string;
  path: string;
  hidden: boolean;
}

function listDrives(): Entry[] {
  const drives: Entry[] = [];
  for (let i = 65; i <= 90; i++) {
    const letter = String.fromCharCode(i);
    const root = `${letter}:\\`;
    try {
      if (fs.existsSync(root)) drives.push({ name: `${letter}:`, path: root, hidden: false });
    } catch {
      // ignore
    }
  }
  return drives;
}

// Simple folder browser for the local workspace picker (Code mode only).
export async function GET(req: NextRequest) {
  // Code mode is off for now. Flip CODE_MODE_ENABLED in lib/features.ts to turn it back on.
  if (!CODE_MODE_ENABLED) {
    return NextResponse.json({ ok: false, error: CODE_COMING_SOON_MESSAGE, code: 'CODE_COMING_SOON' }, { status: 503 });
  }

  const requested = req.nextUrl.searchParams.get('path');
  const home = os.homedir();

  if (!requested) {
    return NextResponse.json({
      path: null,
      parent: null,
      home,
      homeName: path.basename(home) || home,
      entries: listDrives(),
      isRootList: true,
    });
  }

  let target = requested;
  if (target === '~') target = home;
  if (!path.isAbsolute(target)) {
    return NextResponse.json({ error: 'Path must be a full folder path.' }, { status: 400 });
  }
  target = path.resolve(target);

  let stat: fs.Stats;
  try {
    stat = fs.statSync(target);
  } catch {
    return NextResponse.json({ error: 'That folder does not exist.' }, { status: 404 });
  }
  if (!stat.isDirectory()) {
    return NextResponse.json({ error: 'That path is not a folder.' }, { status: 400 });
  }

  let names: fs.Dirent[] = [];
  try {
    names = fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return NextResponse.json({ error: 'This folder cannot be read (permission denied).' }, { status: 403 });
  }

  const entries: Entry[] = [];
  for (const dirent of names) {
    if (!dirent.isDirectory() && !dirent.isSymbolicLink()) continue;
    const full = path.join(target, dirent.name);
    try {
      if (!fs.statSync(full).isDirectory()) continue;
    } catch {
      continue;
    }
    entries.push({ name: dirent.name, path: full, hidden: dirent.name.startsWith('.') });
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const parent = path.dirname(target);
  return NextResponse.json({
    path: target,
    parent: parent === target ? null : parent,
    home,
    homeName: path.basename(home) || home,
    isRootList: false,
    entries: entries.slice(0, 500),
  });
}
