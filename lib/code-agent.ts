import { getProvider } from '@/lib/providers';
import { buildCodeSystemPrompt } from '@/lib/prompts';
import {
  CODE_TOOLS,
  PendingCall,
  READ_ONLY_TOOLS,
  describeCall,
  executeTool,
  stepKind,
  validateWorkspace,
} from '@/lib/workspace';
import type { ProviderMessage, ProviderPart, ProviderToolCall, UsageInfo } from '@/lib/provider-types';
import type { Step } from '@/lib/types';
import { ProviderError } from '@/lib/provider-errors';
import { recordRateLimit, recordUsage } from '@/lib/usage';

export interface CodeAgentSettings {
  temperature?: number;
  maxOutputTokens?: number;
  systemPrompt?: string;
}

export type CodeAgentEvent =
  | { type: 'delta'; text: string }
  | { type: 'step'; step: Step }
  | { type: 'approval'; calls: PendingCall[] }
  | { type: 'info'; text: string }
  | { type: 'done'; contents: ProviderMessage[]; pending: PendingCall[] };

const MAX_ITERATIONS = 12;

export async function runCodeAgent(options: {
  apiKey: string;
  workspace: string;
  model: string;
  settings: CodeAgentSettings;
  contents: ProviderMessage[];
  userText?: string;
  signal?: AbortSignal;
  emit: (event: CodeAgentEvent) => void;
}): Promise<void> {
  const { apiKey, model, settings, signal, emit } = options;
  const root = validateWorkspace(options.workspace);
  const provider = getProvider();
  const system = buildCodeSystemPrompt(root, settings.systemPrompt);
  const messages: ProviderMessage[] = [...options.contents];

  if (options.userText && options.userText.trim()) {
    messages.push({ role: 'user', parts: [{ type: 'text', text: options.userText }] });
  }

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const calls: ProviderToolCall[] = [];
    let text = '';
    let usage: UsageInfo | null = null;

    try {
      for await (const ev of provider.stream({
        apiKey,
        model,
        messages,
        system,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        tools: CODE_TOOLS,
        signal,
      })) {
        if (ev.type === 'text') {
          text += ev.text;
          emit({ type: 'delta', text: ev.text });
        } else if (ev.type === 'tool_call') {
          calls.push(ev.call);
        } else if (ev.type === 'usage') {
          usage = ev.usage;
        }
      }
    } catch (err) {
      if (err instanceof ProviderError && err.code === 'RATE_LIMIT') {
        recordRateLimit({
          model,
          mode: 'code',
          status: err.status ?? 429,
          message: err.upstream || err.message,
          ...(err.info ?? {}),
        });
      }
      throw err;
    } finally {
      // Each model request in the agent loop is a real request; log its tokens once it finishes.
      if (usage) {
        recordUsage({
          model,
          mode: 'code',
          promptTokens: usage.promptTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.totalTokens,
        });
      }
    }

    if (calls.length === 0) {
      if (text) messages.push({ role: 'assistant', parts: [{ type: 'text', text }] });
      emit({ type: 'done', contents: messages, pending: [] });
      return;
    }

    const assistantParts: ProviderPart[] = [];
    if (text) assistantParts.push({ type: 'text', text });
    for (const call of calls) assistantParts.push(call);
    messages.push({ role: 'assistant', parts: assistantParts });

    const pending: PendingCall[] = [];

    for (const call of calls) {
      if (READ_ONLY_TOOLS.has(call.name)) {
        const result = await executeTool(root, call.name, call.args ?? {}, signal);
        const described = describeCall(call);
        const step: Step = {
          id: call.id,
          kind: stepKind(call.name),
          title: described.title,
          detail: described.detail,
          output: result.output,
          status: result.ok ? 'ok' : 'error',
        };
        emit({ type: 'step', step });
        messages.push({
          role: 'user',
          parts: [{ type: 'tool_result', id: call.id, name: call.name, result: { ok: result.ok, output: result.output } }],
        });
      } else {
        pending.push(describeCall(call));
      }
    }

    if (pending.length > 0) {
      emit({ type: 'approval', calls: pending });
      emit({ type: 'done', contents: messages, pending });
      return;
    }
  }

  emit({ type: 'info', text: 'Stopped after the maximum number of steps.' });
  emit({ type: 'done', contents: messages, pending: [] });
}
