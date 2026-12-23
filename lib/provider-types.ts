// Neutral provider types. Only the Gemini provider is implemented in v1,
// but the app talks to the provider layer through these shapes so that
// OpenAI, Anthropic or OpenAI-compatible providers can be added later.

export interface ProviderPartText {
  type: 'text';
  text: string;
}

export interface ProviderToolCall {
  type: 'tool_call';
  id: string;
  name: string;
  args: Record<string, unknown>;
  /** Opaque provider token that must be sent back with the call (for example Gemini thought signatures). */
  signature?: string;
}

export interface ProviderToolResult {
  type: 'tool_result';
  id: string;
  name: string;
  result: unknown;
}

export type ProviderPart = ProviderPartText | ProviderToolCall | ProviderToolResult;

export interface ProviderMessage {
  role: 'user' | 'assistant';
  parts: ProviderPart[];
}

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelInfo {
  id: string;
  name: string;
  description: string;
  inputLimit?: number;
  outputLimit?: number;
}

export interface GenerateOptions {
  apiKey: string;
  model: string;
  messages: ProviderMessage[];
  system?: string;
  temperature?: number;
  maxOutputTokens?: number;
  tools?: ToolDef[];
  signal?: AbortSignal;
}

export interface UsageInfo {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; call: ProviderToolCall }
  | { type: 'usage'; usage: UsageInfo }
  | { type: 'done' };

export interface Provider {
  readonly id: string;
  readonly label: string;
  listModels(apiKey: string): Promise<ModelInfo[]>;
  stream(options: GenerateOptions): AsyncGenerator<StreamEvent, void, unknown>;
}
