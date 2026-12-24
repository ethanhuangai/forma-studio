'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, ChatMessage, Conversation } from '@/lib/types';
import type { ConnectionStatus } from '@/components/SettingsPanel';
import type { Skill } from '@/lib/skills-shared';
import { composeSkillPrompt } from '@/lib/skills-shared';
import type { PickerProps } from '@/components/ModelPicker';
import Markdown from '@/components/Markdown';
import Composer from '@/components/Composer';
import { FormaGlyph, PencilIcon, RetryIcon } from '@/components/Icons';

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

type ApiMessage = { role: 'user' | 'assistant'; content: string };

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

/** Turns stored messages into the chat history the API expects. Errors and empty turns are dropped. */
function toApiHistory(messages: ChatMessage[]): ApiMessage[] {
  return messages
    .filter((m) => !m.errorText && (m.content.trim().length > 0 || !!m.skill))
    .map((m) => ({
      role: m.role,
      content: m.skill ? composeSkillPrompt(m.skill, m.content, 'chat') : m.content,
    }));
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmEditId, setConfirmEditId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const abortConvRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const editAreaRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);

  const messages = (conversation?.messages ?? []) as ChatMessage[];

  // Stop a stream that belongs to a different chat. A stream for the chat that just
  // got its id must keep running. Also close any message editor.
  useEffect(() => {
    stickRef.current = true;
    setEditingId(null);
    setEditText('');
    setConfirmEditId(null);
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

  // Put the caret at the end when an edit opens, and grow the box with the text.
  useEffect(() => {
    if (!editingId) return;
    const ta = editAreaRef.current;
    if (!ta) return;
    ta.focus();
    const end = ta.value.length;
    ta.setSelectionRange(end, end);
  }, [editingId]);

  useEffect(() => {
    if (!editingId) return;
    const ta = editAreaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(200, Math.max(44, ta.scrollHeight))}px`;
  }, [editText, editingId]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditText('');
    setConfirmEditId(null);
  }, []);

  /**
   * Shows a base conversation that already ends with an empty assistant turn, streams
   * the reply into that turn, then saves the result. Used by send, retry and edit.
   */
  const runStream = useCallback(
    async (base: Conversation, assistantId: string, historyForApi: ApiMessage[]) => {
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

      stickRef.current = true;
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
    [persist, setConversation, settings],
  );

  const send = useCallback(
    async (raw: string, skill: Skill | null) => {
      const text = raw.trim();
      if ((!text && !skill) || streaming) return;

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
      const historyForApi = toApiHistory([...messages, userMsg]);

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

      cancelEdit();
      await runStream(base, assistantId, historyForApi);
    },
    [cancelEdit, conversation, messages, runStream, settings.model, streaming],
  );

  /** Sends the last user message again, replacing the last reply or error box. */
  const retryLast = async () => {
    if (streaming || !conversation) return;
    const msgs = messages;
    const target = msgs[msgs.length - 1];
    if (!target || target.role !== 'assistant') return;
    let userIndex = msgs.length - 2;
    while (userIndex >= 0 && msgs[userIndex].role !== 'user') userIndex--;
    if (userIndex < 0) return;

    const userMsg = msgs[userIndex];
    const before = msgs.slice(0, userIndex);
    const now = Date.now();
    const assistantId = uid();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      model: settings.model,
    };
    const historyForApi = toApiHistory([...before, userMsg]);
    const base: Conversation = {
      ...conversation,
      model: settings.model,
      messages: [...before, userMsg, assistantMsg],
      updatedAt: now,
    };
    cancelEdit();
    await runStream(base, assistantId, historyForApi);
  };

  /** Replaces a user message with the edited text, drops everything after it, and streams a new reply. */
  const editAndResend = async (messageId: string, text: string) => {
    if (streaming || !conversation) return;
    const msgs = messages;
    const index = msgs.findIndex((m) => m.id === messageId);
    if (index < 0) return;
    const original = msgs[index];
    if (original.role !== 'user') return;

    const editedUser: ChatMessage = { ...original, content: text };
    const before = msgs.slice(0, index);
    const now = Date.now();
    const assistantId = uid();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      model: settings.model,
    };
    const historyForApi = toApiHistory([...before, editedUser]);
    const base: Conversation = {
      ...conversation,
      model: settings.model,
      messages: [...before, editedUser, assistantMsg],
      updatedAt: now,
    };
    cancelEdit();
    await runStream(base, assistantId, historyForApi);
  };

  const startEdit = (m: ChatMessage) => {
    if (streaming || m.role !== 'user') return;
    setEditingId(m.id);
    setEditText(m.content);
    setConfirmEditId(null);
  };

  /** Runs when Resend is pressed or Enter is hit inside the inline editor. */
  const submitEdit = () => {
    if (!editingId || streaming) return;
    const m = messages.find((x) => x.id === editingId);
    if (!m) {
      cancelEdit();
      return;
    }
    const index = messages.indexOf(m);
    const text = editText.trim();
    if (!text && !m.skill) return;
    if (text === m.content) {
      // Nothing changed, so there is nothing to send again.
      cancelEdit();
      return;
    }
    const hasLater = index < messages.length - 1;
    if (hasLater && confirmEditId !== editingId) {
      setConfirmEditId(editingId);
      return;
    }
    void editAndResend(m.id, text);
  };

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
            {messages.map((m, i) => {
              const isLast = i === messages.length - 1;
              const isStreamingThis = streaming && isLast && m.id === lastMessage?.id;
              const canRetry = isLast && !streaming;

              if (m.role === 'user') {
                if (editingId === m.id) {
                  return (
                    <div key={m.id} className="msg user">
                      <div className="msg-edit m-row">
                        {m.skill && (
                          <div className="msg-skill-chip" title={m.skill.description}>
                            /{m.skill.name}
                          </div>
                        )}
                        <textarea
                          ref={editAreaRef}
                          className="msg-edit-input"
                          value={editText}
                          onChange={(e) => {
                            setEditText(e.target.value);
                            if (confirmEditId === m.id) setConfirmEditId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              submitEdit();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              cancelEdit();
                            }
                          }}
                          rows={2}
                          aria-label="Edit message"
                          spellCheck={false}
                        />
                        {confirmEditId === m.id ? (
                          <div className="msg-edit-confirm" role="alert">
                            <span>Edit and resend will remove the messages after this one.</span>
                            <span className="msg-edit-actions">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={cancelEdit}>
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => void editAndResend(m.id, editText.trim())}
                                disabled={streaming}
                              >
                                Resend
                              </button>
                            </span>
                          </div>
                        ) : (
                          <div className="msg-edit-actions">
                            <span className="msg-edit-hint">Enter to resend · Esc to cancel</span>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={cancelEdit}>
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={submitEdit}
                              disabled={streaming || (!editText.trim() && !m.skill)}
                            >
                              Resend
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={m.id} className="msg user">
                    <div className="msg-user-wrap">
                      <button
                        type="button"
                        className="msg-icon-btn msg-edit-btn"
                        title="Edit message"
                        aria-label="Edit message"
                        onClick={() => startEdit(m)}
                        disabled={streaming}
                      >
                        <PencilIcon size={13} />
                      </button>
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
                  </div>
                );
              }

              return (
                <div key={m.id} className={`msg assistant${isStreamingThis ? ' streaming' : ''}`}>
                  <div className="assistant-avatar" aria-hidden>
                    <FormaGlyph size={16} />
                  </div>
                  <div className="assistant-body">
                    {m.content ? (
                      <Markdown content={m.content} />
                    ) : isStreamingThis && !m.errorText ? (
                      <div className="typing-dots" aria-label="Thinking">
                        <i />
                        <i />
                        <i />
                      </div>
                    ) : null}
                    {m.errorText && (
                      <div className="error-box" role="alert" style={{ marginTop: m.content ? 10 : 0 }}>
                        <strong>That did not work</strong>
                        <span>{m.errorText}</span>
                        {canRetry && (
                          <div className="error-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void retryLast()}
                              title="Send the last message again"
                            >
                              <RetryIcon size={13} /> Retry
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {!isStreamingThis && m.content && !m.errorText && (m.model || canRetry) ? (
                      <div className="assistant-foot">
                        {m.model ? <span className="assistant-meta">{m.model}</span> : null}
                        {canRetry ? (
                          <button
                            type="button"
                            className="msg-action"
                            onClick={() => void retryLast()}
                            title="Send the last message again"
                            aria-label="Retry reply"
                          >
                            <RetryIcon size={13} /> Retry
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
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
