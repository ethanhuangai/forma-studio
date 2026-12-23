import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { StepKind, StepStatus } from '@/lib/types';
import type { ProviderToolCall, ToolDef } from '@/lib/provider-types';

export class WorkspaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

export interface ToolResult {
  ok: boolean;
  output: string;
}

export interface PendingCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  kind: StepKind;
  title: string;
  detail: string;
  preview?: string;
}

export const READ_ONLY_TOOLS = new Set(['list_files', 'read_file']);
export const APPROVAL_TOOLS = new Set(['write_file', 'edit_file', 'run_command']);

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', '__pycache__', '.venv', 'venv', '.turbo']);
const MAX_READ_BYTES = 400_000;
const MAX_OUTPUT_CHARS = 30_000;
const MAX_COMMAND_OUTPUT = 16_000;

export const CODE_TOOLS: ToolDef[] = [
  {
    name: 'list_files',
    description: 'List files and folders inside the workspace. Read-only; runs without approval.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Folder to list, relative to the workspace root. Use "." or leave empty for the root.' },
        depth: { type: 'integer', description: 'How many folder levels to show. 1 to 3. Default 2.' },
      },
    },
  },
  {
    name: 'read_file',
    description: 'Read a text file inside the workspace. Read-only; runs without approval.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root.' },
        start_line: { type: 'integer', description: 'Optional first line to read (1-based).' },
        end_line: { type: 'integer', description: 'Optional last line to read (inclusive).' },
      },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description: 'Create a file or replace its full contents. Needs user approval before it runs.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root.' },
        content: { type: 'string', description: 'Full text content of the file.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'edit_file',
    description: 'Replace one exact piece of text in an existing file. Needs user approval before it runs.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root.' },
        old_text: { type: 'string', description: 'Exact text to find in the file.' },
        new_text: { type: 'string', description: 'Text to put in place of old_text.' },
      },
      required: ['path', 'old_text', 'new_text'],
    },
  },
  {
    name: 'run_command',
    description: 'Run a shell command in the workspace folder. Needs user approval before it runs.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to run.' },
        timeout_ms: { type: 'integer', description: 'Timeout in milliseconds. Default 20000, max 60000.' },
      },
      required: ['command'],
    },
  },
];

/** Validate the chosen workspace folder and return its real path. */
export function validateWorkspace(workspace: string): string {
  if (!workspace || !workspace.trim()) {
    throw new WorkspaceError('Pick a workspace folder first.');
  }
  const raw = workspace.trim();
  if (!path.isAbsolute(raw)) {
    throw new WorkspaceError('The workspace path must be a full folder path, for example C:\\Users\\you\\project.');
  }
  let real: string;
  try {
    real = fs.realpathSync.native(raw);
  } catch {
    throw new WorkspaceError('That workspace folder does not exist. Pick another folder.');
  }
  if (!fs.statSync(real).isDirectory()) {
    throw new WorkspaceError('The workspace path is not a folder. Pick a folder.');
  }
  return real;
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Resolve a model-supplied path inside the workspace.
 * Rejects absolute paths, parent traversal and symlinks that point outside the folder.
 */
export function resolveInsideWorkspace(root: string, inputPath: unknown): string {
  if (typeof inputPath !== 'string') throw new WorkspaceError('Missing file path.');
  const rel = inputPath.trim();
  if (!rel) throw new WorkspaceError('Missing file path.');
  if (rel.includes('\0')) throw new WorkspaceError('Invalid path.');
  if (path.isAbsolute(rel) || path.win32.isAbsolute(rel) || path.posix.isAbsolute(rel)) {
    throw new WorkspaceError(`Path must be relative to the workspace: ${inputPath}`);
  }
  const resolved = path.resolve(root, rel);
  if (!isInside(root, resolved)) {
    throw new WorkspaceError(`Path is outside the workspace and was rejected: ${inputPath}`);
  }
  // Check the nearest existing ancestor through symlinks, so links cannot escape the folder.
  let probe = resolved;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (fs.existsSync(probe)) {
    let real: string;
    try {
      real = fs.realpathSync.native(probe);
    } catch {
      throw new WorkspaceError(`Path could not be resolved: ${inputPath}`);
    }
    if (!isInside(root, real)) {
      throw new WorkspaceError(`Path is outside the workspace and was rejected: ${inputPath}`);
    }
  }
  return resolved;
}

function relPath(root: string, abs: string): string {
  const rel = path.relative(root, abs);
  return rel === '' ? '.' : rel.split(path.sep).join('/');
}

function toInt(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function stepKind(name: string): StepKind {
  switch (name) {
    case 'list_files':
      return 'list';
    case 'read_file':
      return 'read';
    case 'write_file':
      return 'write';
    case 'edit_file':
      return 'edit';
    default:
      return 'command';
  }
}

export function describeCall(call: Pick<ProviderToolCall, 'id' | 'name' | 'args'>): PendingCall {
  const kind = stepKind(call.name);
  const args = call.args ?? {};
  if (kind === 'write') {
    const p = str(args.path) || '(no path)';
    const content = str(args.content);
    return {
      ...call,
      kind,
      title: `Write ${p}`,
      detail: `${content.length.toLocaleString()} characters`,
      preview: content.length > 4000 ? `${content.slice(0, 4000)}\n… (${content.length - 4000} more characters)` : content,
    };
  }
  if (kind === 'edit') {
    const p = str(args.path) || '(no path)';
    const oldText = str(args.old_text);
    const newText = str(args.new_text);
    return {
      ...call,
      kind,
      title: `Edit ${p}`,
      detail: 'Replace a piece of text',
      preview: `--- before\n${oldText.slice(0, 1600)}\n+++ after\n${newText.slice(0, 1600)}`,
    };
  }
  if (kind === 'command') {
    const command = str(args.command) || '(no command)';
    return { ...call, kind, title: `Run command`, detail: command, preview: command };
  }
  if (kind === 'list') {
    const p = str(args.path) || '.';
    return { ...call, kind, title: `List ${p}`, detail: 'Read-only' };
  }
  const p = str(args.path) || '(no path)';
  return { ...call, kind, title: `Read ${p}`, detail: 'Read-only' };
}

function listFiles(root: string, args: Record<string, unknown>): ToolResult {
  const base = resolveInsideWorkspace(root, str(args.path) || '.');
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) {
    return { ok: false, output: `Not a folder: ${relPath(root, base)}` };
  }
  const depth = Math.min(3, Math.max(1, toInt(args.depth, 2)));
  const lines: string[] = [];
  const walk = (dir: string, level: number, prefix: string) => {
    if (lines.length >= 300) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      lines.push(`${prefix}(cannot read folder)`);
      return;
    }
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (lines.length >= 300) {
        lines.push(`${prefix}… (list cut at 300 entries)`);
        return;
      }
      const full = path.join(dir, entry.name);
      const isDir = entry.isDirectory();
      lines.push(`${prefix}${entry.name}${isDir ? '/' : ''}`);
      if (isDir && level < depth && !SKIP_DIRS.has(entry.name)) {
        walk(full, level + 1, `${prefix}  `);
      }
    }
  };
  walk(base, 1, '');
  return { ok: true, output: lines.length ? lines.join('\n') : '(empty folder)' };
}

function readFile(root: string, args: Record<string, unknown>): ToolResult {
  const abs = resolveInsideWorkspace(root, args.path);
  const rel = relPath(root, abs);
  if (!fs.existsSync(abs)) return { ok: false, output: `File not found: ${rel}` };
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) return { ok: false, output: `That is a folder, not a file: ${rel}` };
  if (stat.size > MAX_READ_BYTES) {
    return { ok: false, output: `File is too large to read in one step (${stat.size} bytes): ${rel}` };
  }
  const buf = fs.readFileSync(abs);
  if (buf.subarray(0, 4096).includes(0)) {
    return { ok: false, output: `File looks binary and cannot be read as text: ${rel}` };
  }
  const text = buf.toString('utf8');
  const allLines = text.split(/\r?\n/);
  const start = Math.max(1, toInt(args.start_line, 1));
  const end = Math.min(allLines.length, toInt(args.end_line, allLines.length));
  if (start > allLines.length) {
    return { ok: false, output: `start_line ${start} is past the end of the file (${allLines.length} lines): ${rel}` };
  }
  let slice = allLines.slice(start - 1, end);
  let note = '';
  const numbered = slice.map((line, i) => `${start + i}| ${line}`).join('\n');
  if (numbered.length > MAX_OUTPUT_CHARS) {
    slice = [];
    let size = 0;
    for (let i = start - 1; i < end; i++) {
      const line = `${i + 1}| ${allLines[i]}\n`;
      if (size + line.length > MAX_OUTPUT_CHARS) break;
      size += line.length;
      slice.push(allLines[i]);
    }
    const lastLine = start + slice.length - 1;
    note = `\n… (output cut at line ${lastLine}; read again with start_line ${lastLine + 1})`;
  }
  const body = slice.map((line, i) => `${start + i}| ${line}`).join('\n');
  return {
    ok: true,
    output: `File: ${rel} (${allLines.length} lines, showing ${start}-${start + slice.length - 1})\n${body}${note}`,
  };
}

function writeFile(root: string, args: Record<string, unknown>): ToolResult {
  const abs = resolveInsideWorkspace(root, args.path);
  const rel = relPath(root, abs);
  if (abs === root) return { ok: false, output: 'Path must point to a file, not the workspace root.' };
  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
    return { ok: false, output: `That is a folder, not a file: ${rel}` };
  }
  const content = str(args.content);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  // Re-check after write so a symlink cannot redirect the write outside the workspace.
  const real = fs.realpathSync.native(abs);
  if (!isInside(root, real)) {
    throw new WorkspaceError(`Path is outside the workspace and was rejected: ${args.path}`);
  }
  const lines = content.length ? content.split(/\r?\n/).length : 0;
  return { ok: true, output: `Wrote ${rel} (${content.length} characters, ${lines} lines).` };
}

function editFile(root: string, args: Record<string, unknown>): ToolResult {
  const abs = resolveInsideWorkspace(root, args.path);
  const rel = relPath(root, abs);
  if (!fs.existsSync(abs)) return { ok: false, output: `File not found: ${rel}` };
  if (fs.statSync(abs).isDirectory()) return { ok: false, output: `That is a folder, not a file: ${rel}` };
  const oldText = str(args.old_text);
  const newText = str(args.new_text);
  if (!oldText) return { ok: false, output: 'old_text must not be empty.' };
  const current = fs.readFileSync(abs, 'utf8');
  const matches = current.split(oldText).length - 1;
  if (matches === 0) {
    return { ok: false, output: `old_text was not found in ${rel}. Read the file again and copy the exact text.` };
  }
  const next = current.replace(oldText, () => newText);
  fs.writeFileSync(abs, next, 'utf8');
  return {
    ok: true,
    output: `Edited ${rel}: replaced ${matches > 1 ? 'the first of ' + matches + ' matches' : '1 match'} (${newText.length - oldText.length >= 0 ? '+' : ''}${newText.length - oldText.length} characters).`,
  };
}

function runCommand(root: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult> {
  const command = str(args.command).trim();
  if (!command) return Promise.resolve({ ok: false, output: 'No command given.' });
  const timeoutMs = Math.min(60_000, Math.max(1_000, toInt(args.timeout_ms, 20_000)));
  return new Promise((resolve) => {
    let output = '';
    let truncated = false;
    let finished = false;
    const child = spawn(command, {
      cwd: root,
      shell: true,
      windowsHide: true,
      env: process.env,
    });
    const append = (chunk: Buffer) => {
      if (truncated) return;
      output += chunk.toString('utf8');
      if (output.length > MAX_COMMAND_OUTPUT) {
        output = output.slice(0, MAX_COMMAND_OUTPUT);
        truncated = true;
      }
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({
        ok: false,
        output: `${output}${truncated ? '\n… (output cut)' : ''}\nTimed out after ${timeoutMs} ms.`,
      });
    }, timeoutMs);
    const onAbort = () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ ok: false, output: `Could not start command: ${err.message}` });
    });
    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({
        ok: code === 0,
        output: `${output}${truncated ? '\n… (output cut)' : ''}\n(exit code ${code ?? 'unknown'})`.trim(),
      });
    });
  });
}

export async function executeTool(root: string, name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult> {
  try {
    switch (name) {
      case 'list_files':
        return listFiles(root, args);
      case 'read_file':
        return readFile(root, args);
      case 'write_file':
        return writeFile(root, args);
      case 'edit_file':
        return editFile(root, args);
      case 'run_command':
        return await runCommand(root, args, signal);
      default:
        return { ok: false, output: `Unknown tool: ${name}` };
    }
  } catch (err) {
    if (err instanceof WorkspaceError) return { ok: false, output: err.message };
    if (err instanceof Error) return { ok: false, output: `Tool failed: ${err.message}` };
    return { ok: false, output: 'Tool failed.' };
  }
}

export function stepStatusFor(result: ToolResult): StepStatus {
  return result.ok ? 'ok' : 'error';
}
