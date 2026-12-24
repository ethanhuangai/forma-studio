import type { ProviderMessage } from '@/lib/provider-types';
import type { PendingCall } from '@/lib/workspace';
import type { MessageSkill } from '@/lib/skills-shared';

export type Mode = 'chat' | 'code';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  model?: string;
  error?: boolean;
  /** Friendly error text shown under the message. Never sent back to the model. */
  errorText?: string;
  /** The skill that was active when this message was sent. */
  skill?: MessageSkill;
}

export type StepKind = 'list' | 'read' | 'write' | 'edit' | 'command';
export type StepStatus = 'ok' | 'error' | 'denied' | 'pending';

export interface Step {
  id: string;
  kind: StepKind;
  title: string;
  detail?: string;
  output?: string;
  status: StepStatus;
}

export interface CodeMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  steps: Step[];
  createdAt: number;
  model?: string;
  error?: boolean;
  errorText?: string;
  /** The skill that was active when this message was sent. */
  skill?: MessageSkill;
}

export interface Conversation {
  id: string;
  title: string;
  mode: Mode;
  model: string;
  workspace?: string;
  messages: Array<ChatMessage | CodeMessage>;
  /** Raw provider conversation for code mode, including tool calls and results. */
  contents?: ProviderMessage[];
  /** Tool calls in code mode that wait for the user's allow/deny decision. */
  pending?: PendingCall[];
  createdAt: number;
  updatedAt: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  mode: Mode;
  model: string;
  updatedAt: number;
  preview: string;
  /** Plain text of every message, used by the Recents search. */
  searchText?: string;
}

export interface AppSettings {
  model: string;
  temperature: number;
  maxOutputTokens: number;
  systemPrompt: string;
  theme: 'dark' | 'light';
  /** Base font size in pixels. */
  fontSize: number;
  workspace: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  model: 'gemini-3.5-flash-lite',
  temperature: 0.7,
  maxOutputTokens: 8192,
  systemPrompt: '',
  theme: 'dark',
  fontSize: 15,
  workspace: '',
};

export const SETTINGS_STORAGE_KEY = 'forma-studio:settings:v1';
