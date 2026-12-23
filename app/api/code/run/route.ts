import { NextRequest } from 'next/server';
import { CODE_COMING_SOON_MESSAGE, CODE_MODE_ENABLED } from '@/lib/features';
import { getActiveKey } from '@/lib/keys';
import { errorToPayload } from '@/lib/provider-errors';
import { runCodeAgent } from '@/lib/code-agent';
import { WorkspaceError } from '@/lib/workspace';
import type { ProviderMessage } from '@/lib/provider-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Commands may run for up to 60 seconds per tool step.
export const maxDuration = 300;

interface RunBody {
  workspace?: string;
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  systemPrompt?: string;
  contents?: ProviderMessage[];
  userText?: string;
}

// Runs the code agent for one turn. Streams newline-delimited JSON events:
// delta | step | approval | info | done | error
export async function POST(req: NextRequest) {
  // Code mode is off for now. Flip CODE_MODE_ENABLED in lib/features.ts to turn it back on.
  if (!CODE_MODE_ENABLED) {
    return Response.json({ ok: false, error: CODE_COMING_SOON_MESSAGE, code: 'CODE_COMING_SOON' }, { status: 503 });
  }

  let body: RunBody;
  try {
    body = (await req.json()) as RunBody;
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // ignore
        }
      };

      const { key } = getActiveKey();
      if (!key) {
        send({ type: 'error', message: 'No API key found. Add API_KEY to the .env file, or paste a key in Settings.' });
        finish();
        return;
      }

      const model = typeof body.model === 'string' ? body.model.trim() : '';
      if (!model) {
        send({ type: 'error', message: 'Pick a model first.' });
        finish();
        return;
      }

      const abort = new AbortController();
      const onAbort = () => abort.abort();
      req.signal.addEventListener('abort', onAbort, { once: true });

      try {
        await runCodeAgent({
          apiKey: key,
          workspace: typeof body.workspace === 'string' ? body.workspace : '',
          model,
          settings: {
            temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
            maxOutputTokens: typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : undefined,
            systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : '',
          },
          contents: Array.isArray(body.contents) ? body.contents : [],
          userText: typeof body.userText === 'string' ? body.userText : undefined,
          signal: abort.signal,
          emit: (event) => send(event),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          send({ type: 'stopped' });
        } else if (err instanceof WorkspaceError) {
          send({ type: 'error', message: err.message });
        } else {
          const payload = errorToPayload(err);
          send({ type: 'error', message: payload.message, code: payload.code });
        }
      } finally {
        req.signal.removeEventListener('abort', onAbort);
        finish();
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
