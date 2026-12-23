import {
  GenerateOptions,
  ModelInfo,
  Provider,
  ProviderMessage,
  ProviderPart,
  ProviderToolCall,
  StreamEvent,
  UsageInfo,
} from '@/lib/provider-types';
import { ProviderError, ProviderErrorCode, friendlyMessage, parseRateLimitInfo } from '@/lib/provider-errors';

// The key in .env is a Google AI Studio key. It must only go to this host.
const GEMINI_HOST = 'https://generativelanguage.googleapis.com';
const GEMINI_BASE = `${GEMINI_HOST}/v1beta`;

interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name?: string; response?: Record<string, unknown> };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface GeminiErrorBody {
  error?: { code?: number; message?: string; status?: string; details?: unknown };
}

export function normalizeModelId(model: string): string {
  return model.replace(/^models\//, '').trim();
}

async function toProviderError(res: Response): Promise<ProviderError> {
  let body: GeminiErrorBody = {};
  let text = '';
  try {
    text = await res.text();
    body = JSON.parse(text) as GeminiErrorBody;
  } catch {
    // keep raw text
  }
  const raw = body.error?.message || text || res.statusText || 'Unknown error';
  const lower = raw.toLowerCase();
  let code: ProviderErrorCode;
  if (res.status === 400 && (lower.includes('api key') || lower.includes('api_key'))) {
    code = 'INVALID_KEY';
  } else if (res.status === 401) {
    code = 'INVALID_KEY';
  } else if (res.status === 403) {
    code = lower.includes('api key') ? 'INVALID_KEY' : 'FORBIDDEN';
  } else if (res.status === 404) {
    code = 'MODEL_NOT_FOUND';
  } else if (res.status === 429) {
    code = 'RATE_LIMIT';
  } else if (res.status >= 500) {
    code = 'UPSTREAM';
  } else {
    code = 'BAD_REQUEST';
  }
  const info = code === 'RATE_LIMIT' ? parseRateLimitInfo(body.error?.details) : undefined;
  return new ProviderError(code, friendlyMessage(code, raw), res.status, raw, info);
}

function partsToGemini(parts: ProviderPart[]): GeminiPart[] {
  const out: GeminiPart[] = [];
  for (const part of parts) {
    if (part.type === 'text') {
      if (part.text.length > 0) out.push({ text: part.text });
    } else if (part.type === 'tool_call') {
      const fc: GeminiPart = { functionCall: { name: part.name, args: part.args ?? {} } };
      // Gemini 3 models require the original thought signature to be sent back with the call.
      if (part.signature) fc.thoughtSignature = part.signature;
      out.push(fc);
    } else if (part.type === 'tool_result') {
      const response =
        part.result && typeof part.result === 'object' && !Array.isArray(part.result)
          ? (part.result as Record<string, unknown>)
          : { result: part.result ?? null };
      out.push({ functionResponse: { name: part.name, response } });
    }
  }
  return out;
}

function toGeminiContents(messages: ProviderMessage[]): GeminiContent[] {
  const contents: GeminiContent[] = [];
  for (const msg of messages) {
    const parts = partsToGemini(msg.parts);
    if (parts.length === 0) continue;
    const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
    // Merge into the previous turn when the role repeats (for example several tool results in a row).
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }
  return contents;
}

function geminiPartsToEvents(parts: GeminiPart[], calls: ProviderToolCall[]): StreamEvent[] {
  const events: StreamEvent[] = [];
  for (const part of parts) {
    if (part.functionCall && part.functionCall.name) {
      calls.push({
        type: 'tool_call',
        id: part.functionCall.id || `call_${calls.length}_${part.functionCall.name}`,
        name: part.functionCall.name,
        args: part.functionCall.args ?? {},
        ...(part.thoughtSignature ? { signature: part.thoughtSignature } : {}),
      });
    } else if (typeof part.text === 'string' && part.text.length > 0 && !part.thought) {
      events.push({ type: 'text', text: part.text });
    }
  }
  return events;
}

export const geminiProvider: Provider = {
  id: 'gemini',
  label: 'Google Gemini',

  async listModels(apiKey: string): Promise<ModelInfo[]> {
    let res: Response;
    try {
      res = await fetch(`${GEMINI_BASE}/models?pageSize=1000`, {
        headers: { 'x-goog-api-key': apiKey },
        cache: 'no-store',
      });
    } catch {
      throw new ProviderError('NETWORK', friendlyMessage('NETWORK', ''));
    }
    if (!res.ok) throw await toProviderError(res);
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
    };
    const models: ModelInfo[] = [];
    for (const m of data.models ?? []) {
      if (!m.name) continue;
      const methods = m.supportedGenerationMethods ?? [];
      if (!methods.includes('generateContent')) continue;
      models.push({
        id: normalizeModelId(m.name),
        name: m.displayName || normalizeModelId(m.name),
        description: m.description || '',
        inputLimit: m.inputTokenLimit,
        outputLimit: m.outputTokenLimit,
      });
    }
    // Put current general-purpose Gemini text models first, then the rest.
    const preferred = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-flash-latest'];
    const score = (id: string): number => {
      const lower = id.toLowerCase();
      const preferredIndex = preferred.indexOf(lower);
      if (preferredIndex >= 0) return preferredIndex;
      const isGeneralText =
        lower.startsWith('gemini') &&
        !lower.includes('tts') &&
        !lower.includes('image') &&
        !lower.includes('robotics') &&
        !lower.includes('computer-use') &&
        !lower.includes('deep-research') &&
        !lower.includes('transcribe');
      if (isGeneralText) return 10;
      if (lower.startsWith('gemini')) return 20;
      return 30;
    };
    models.sort((a, b) => score(a.id) - score(b.id) || a.name.localeCompare(b.name));
    return models;
  },

  async *stream(options: GenerateOptions): AsyncGenerator<StreamEvent, void, unknown> {
    const model = normalizeModelId(options.model);
    if (!model) throw new ProviderError('BAD_REQUEST', 'Pick a model first.');

    const body: Record<string, unknown> = {
      contents: toGeminiContents(options.messages),
    };
    const system = options.system?.trim();
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const generationConfig: Record<string, unknown> = {};
    if (typeof options.temperature === 'number') generationConfig.temperature = options.temperature;
    if (typeof options.maxOutputTokens === 'number' && options.maxOutputTokens > 0) {
      generationConfig.maxOutputTokens = options.maxOutputTokens;
    }
    if (Object.keys(generationConfig).length > 0) body.generationConfig = generationConfig;
    if (options.tools && options.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: options.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }

    let res: Response;
    try {
      res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': options.apiKey,
        },
        body: JSON.stringify(body),
        signal: options.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      throw new ProviderError('NETWORK', friendlyMessage('NETWORK', ''));
    }
    if (!res.ok) throw await toProviderError(res);
    if (!res.body) throw new ProviderError('UPSTREAM', 'The model returned an empty response.');

    const calls: ProviderToolCall[] = [];
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let sawFinish = false;
    let lastUsage: UsageInfo | null = null;

    const handleLine = (line: string): StreamEvent[] => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return [];
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return [];
      let json: {
        candidates?: Array<{ content?: { parts?: GeminiPart[] }; finishReason?: string }>;
        promptFeedback?: { blockReason?: string };
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
      };
      try {
        json = JSON.parse(payload);
      } catch {
        return [];
      }
      if (json.promptFeedback?.blockReason) {
        throw new ProviderError(
          'BLOCKED',
          `The model blocked this request (${json.promptFeedback.blockReason}). Try rephrasing your message.`,
        );
      }
      const candidate = json.candidates?.[0];
      if (candidate?.finishReason) sawFinish = true;
      const u = json.usageMetadata;
      if (u && (typeof u.totalTokenCount === 'number' || typeof u.promptTokenCount === 'number')) {
        const promptTokens = u.promptTokenCount ?? 0;
        const outputTokens = u.candidatesTokenCount ?? 0;
        lastUsage = {
          promptTokens,
          outputTokens,
          totalTokens: u.totalTokenCount ?? promptTokens + outputTokens,
        };
      }
      const parts = candidate?.content?.parts ?? [];
      return geminiPartsToEvents(parts, calls);
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        for (const ev of handleLine(line)) yield ev;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const ev of handleLine(buffer)) yield ev;
    }
    // A complete Gemini stream always carries a finishReason. If it is missing and no
    // tool call arrived, the connection closed early, so flag the partial reply.
    if (!sawFinish && calls.length === 0) {
      throw new ProviderError(
        'UPSTREAM',
        'The connection to Gemini closed before the reply was complete. Please try again.',
      );
    }
    if (lastUsage) yield { type: 'usage', usage: lastUsage };
    for (const call of calls) yield { type: 'tool_call', call };
    yield { type: 'done' };
  },
};
