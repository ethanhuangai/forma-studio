import { NextRequest } from 'next/server';
import { getActiveKey } from '@/lib/keys';
import { getProvider } from '@/lib/providers';
import { errorToPayload, ProviderError } from '@/lib/provider-errors';
import { buildChatSystemPrompt } from '@/lib/prompts';
import type { ProviderMessage, UsageInfo } from '@/lib/provider-types';
import { recordRateLimit, recordUsage } from '@/lib/usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ChatBody {
  model?: string;
  messages?: Array<{ role?: string; content?: string }>;
  temperature?: number;
  maxOutputTokens?: number;
  systemPrompt?: string;
}

// Streams the reply as newline-delimited JSON events:
// { type: 'delta', text } | { type: 'error', message } | { type: 'done' }
export async function POST(req: NextRequest) {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const { key } = getActiveKey();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        } catch {
          // Stream already closed by the client.
        }
      };

      if (!key) {
        send({
          type: 'error',
          message: 'No API key found. Add API_KEY to the .env file, or paste a key in Settings.',
        });
        controller.close();
        return;
      }

      const model = typeof body.model === 'string' ? body.model.trim() : '';
      if (!model) {
        send({ type: 'error', message: 'Pick a model first.' });
        controller.close();
        return;
      }

      const messages: ProviderMessage[] = (body.messages ?? [])
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.length > 0)
        .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', parts: [{ type: 'text', text: m.content as string }] }));

      if (messages.length === 0) {
        send({ type: 'error', message: 'Write a message first.' });
        controller.close();
        return;
      }

      const abort = new AbortController();
      const onAbort = () => abort.abort();
      req.signal.addEventListener('abort', onAbort, { once: true });
      let usage: UsageInfo | null = null;

      try {
        const provider = getProvider();
        for await (const ev of provider.stream({
          apiKey: key,
          model,
          messages,
          system: buildChatSystemPrompt(typeof body.systemPrompt === 'string' ? body.systemPrompt : ''),
          temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
          maxOutputTokens: typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : undefined,
          signal: abort.signal,
        })) {
          if (ev.type === 'text') send({ type: 'delta', text: ev.text });
          else if (ev.type === 'usage') usage = ev.usage;
          else if (ev.type === 'done') send({ type: 'done' });
        }
      } catch (err) {
        if (err instanceof ProviderError && err.code === 'RATE_LIMIT') {
          recordRateLimit({
            model,
            mode: 'chat',
            status: err.status ?? 429,
            message: err.upstream || err.message,
            ...(err.info ?? {}),
          });
        }
        if (!(err instanceof Error && err.name === 'AbortError')) {
          const payload = errorToPayload(err);
          send({ type: 'error', message: payload.message, code: payload.code });
        }
      } finally {
        if (usage) {
          recordUsage({
            model,
            mode: 'chat',
            promptTokens: usage.promptTokens,
            outputTokens: usage.outputTokens,
            totalTokens: usage.totalTokens,
          });
        }
        req.signal.removeEventListener('abort', onAbort);
        try {
          controller.close();
        } catch {
          // ignore
        }
      }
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
