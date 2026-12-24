'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, ChatMessage, Conversation } from '@/lib/types';
import type { ConnectionStatus } from '@/components/SettingsPanel';
import type { Skill } from '@/lib/skills-shared';
import { composeSkillPrompt } from '@/lib/skills-shared';
import type { PickerProps } from '@/components/ModelPicker';
import Markdown from '@/components/Markdown';
import Composer from '@/components/Composer';
import { FormaGlyph } from '@/components/Icons';

interface Props {
  settings: AppSettings;
  conversation: Conversation | null;
  setConversation: (c: Conversation | null) => void;
  persist: (c: Conversation) => Promise<void> | void;
  status: ConnectionStatus;
  skills: Skill[];
  onOpenSkills: () => void;
  onOpenSettings: () => void;
  picker: PickerProps;
}

function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function makeTitle(text: string, skillName?: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return skillName ? `/${skillName}` : 'New chat';
  return line.length > 48 ? `${line.slice(0, 48)}…` : line;
}

export default function ChatView({
  settings,
  conversation,
  setConversation,
  persist,
  status,
  skills,
  onOpenSkills,
  onOpenSettings,
  picker,
}: Props) {
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const abortConvRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const messages = (conversation?.messages ?? []) as ChatMessage[];

  // Stop a stream that belongs to a different chat. A stream for the chat that just
  // got its id must keep running.
  useEffect(() => {
    stickRef.current = true;
    if (abortRef.current && abortConvRef.current !== (conversation?.id ?? null)) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, [conversation?.id]);

  // Stop any active stream when this view unmounts.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const send = useCallback(
    async (raw: string, skill: Skill | null) => {
      const text = raw.trim();
      if ((!text && !skill) || streaming) return;
      stickRef.current = true;

      const now = Date.now();
      const skillRef = skill ? { name: skill.name, description: skill.description, instructions: skill.instructions } : undefined;
      const userMsg: ChatMessage = { id: uid(), role: 'user', content: text, createdAt: now, ...(skillRef ? { skill: skillRef } : {}) };
      const assistantId = uid();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        model: settings.model,
      };
      const history: ChatMessage[] = [...messages, userMsg];
      const historyForApi = history
        .filter((m) => !m.errorText && (m.content.trim().length > 0 || !!m.skill))
        .map((m) => ({
          role: m.role,
          content: m.skill ? composeSkillPrompt(m.skill, m.content, 'chat') : m.content,
        }));

      const base: Conversation = conversation
        ? {
            ...conversation,
            model: settings.model,
            messages: [...messages, userMsg, assistantMsg],
            updatedAt: now,
          }
        : {
            id: uid(),
            title: makeTitle(text, skill?.name),
            mode: 'chat',
            model: settings.model,
            messages: [userMsg, assistantMsg],
            createdAt: now,
            updatedAt: now,
          };

      let current = base;
      const patch = (fn: (c: Conversation) => Conversation) => {
        current = fn(current);
        setConversation(current);
      };
      const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
        patch((c) => ({
          ...c,
          messages: c.messages.map((m) => (m.id === assistantId ? fn(m as ChatMessage) : m)),
        }));
      };

      setConversation(current);
      setStreaming(true);
      const ac = new AbortController();
      abortRef.current = ac;
      abortConvRef.current = base.id;
      let stopped = false;

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: settings.model,
            messages: historyForApi,
            temperature: settings.temperature,
            maxOutputTokens: settings.maxOutputTokens,
            systemPrompt: settings.systemPrompt,
          }),
          signal: ac.signal,
        });

        if (!res.ok || !res.body) {
          let msg = 'The request failed. Try again.';
          try {
            const j = (await res.json()) as { error?: string };
            if (j.error) msg = j.error;
          } catch {
            // ignore parse failure
          }
          patchAssistant((m) => ({ ...m, errorText: msg }));
        } else {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          const handleLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            let ev: { type?: string; text?: string; message?: string };
            try {
              ev = JSON.parse(trimmed);
            } catch {
              return;
            }
            if (ev.type === 'delta' && typeof ev.text === 'string') {
              patchAssistant((m) => ({ ...m, content: m.content + ev.text }));
            } else if (ev.type === 'error') {
              patchAssistant((m) => ({ ...m, errorText: ev.message || 'Something went wrong.' }));
            }
          };
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let idx: number;
            while ((idx = buffer.indexOf('\n')) !== -1) {
              const line = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 1);
              handleLine(line);
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) handleLine(buffer);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          stopped = true;
        } else {
          patchAssistant((m) => ({ ...m, errorText: 'Could not reach the local server. Is the app still running?' }));
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
      }

      // If the user stopped before any text arrived, drop the empty reply bubble.
      const finalAssistant = current.messages.find((m) => m.id === assistantId) as ChatMessage | undefined;
      if (stopped && finalAssistant && !finalAssistant.content && !finalAssistant.errorText) {
        current = { ...current, messages: current.messages.filter((m) => m.id !== assistantId) };
      }
      const hasContent = current.messages.some(
        (m) => m.id === assistantId && ((m as ChatMessage).content || (m as ChatMessage).errorText),
      );
      setConversation(current);
      if (hasContent) {
        await persist(current);
      }
    },
    [conversation, messages, persist, setConversation, settings, streaming],
  );

  const stop = () => {
    abortRef.current?.abort();
  };

  const lastMessage = messages[messages.length - 1];
  const waitingForFirstToken =
    streaming && lastMessage?.role === 'assistant' && !lastMessage.content && !lastMessage.errorText;

  return (
    <>
      {messages.length === 0 ? (
        <div className="empty-state" key={`empty-${conversation?.id ?? 'new'}`}>
          <div className="empty-mark m-mark" aria-hidden>
            <FormaGlyph size={30} />
          </div>
          <div className="empty-kicker m-rise">Chat</div>
          <h1 className="empty-title m-rise">
            What would you like to <em>think through</em>?
          </h1>
          <p className="empty-note m-rise">
            {status.loading
              ? 'Checking your connection to Gemini…'
              : status.connected
                ? 'Type / to call a skill. Your conversations stay on this PC.'
                : 'Connect a Gemini API key in Settings to start chatting.'}
          </p>
          {!status.loading && !status.connected && (
            <div className="empty-action m-rise">
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
                Open Settings
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="scroll-area m-view" key={conversation?.id ?? 'new'} ref={scrollRef} onScroll={onScroll}>
          <div className="thread">
            {messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="msg user">
                  <div className="msg-user-bubble">
                    {m.skill && (
                      <div className="msg-skill-chip" title={m.skill.description}>
                        /{m.skill.name}
                      </div>
                    )}
                    {m.content ? (
                      <span className="msg-user-text">{m.content}</span>
                    ) : (
                      <span className="msg-user-text msg-user-muted">Used skill /{m.skill?.name}</span>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  key={m.id}
                  className={`msg assistant${streaming && m.id === lastMessage?.id ? ' streaming' : ''}`}
                >
                  <div className="assistant-avatar" aria-hidden>
                    <FormaGlyph size={16} />
                  </div>
                  <div className="assistant-body">
                    {m.content ? (
                      <Markdown content={m.content} />
                    ) : streaming && m.id === lastMessage?.id && !m.errorText ? (
                      <div className="typing-dots" aria-label="Thinking">
                        <i />
                        <i />
                        <i />
                      </div>
                    ) : null}
                    {m.errorText && (
                      <div className="error-box" role="alert" style={{ marginTop: m.content ? 10 : 0 }}>
                        <strong>That did not work</strong>
                        {m.errorText}
                      </div>
                    )}
                    {!streaming && m.content && !m.errorText && m.model ? (
                      <div className="assistant-meta">{m.model}</div>
                    ) : null}
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      )}

      <Composer
        placeholder={waitingForFirstToken ? 'Forma Studio is thinking…' : 'Message Forma Studio'}
        hint="Enter to send · Shift+Enter for a new line · Type / for skills"
        resetKey={conversation?.id ?? 'new-chat'}
        streaming={streaming}
        onStop={stop}
        onSubmit={(text, skill) => void send(text, skill)}
        skills={skills}
        onOpenSkills={onOpenSkills}
        picker={picker}
      />
    </>
  );
}
