'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, CodeMessage, Conversation, Step } from '@/lib/types';
import type { ProviderMessage } from '@/lib/provider-types';
import type { PendingCall, ToolResult } from '@/lib/workspace';
import type { ConnectionStatus } from '@/components/SettingsPanel';
import type { Skill } from '@/lib/skills-shared';
import { composeSkillPrompt } from '@/lib/skills-shared';
import type { PickerProps } from '@/components/ModelPicker';
import Markdown from '@/components/Markdown';
import Composer from '@/components/Composer';
import {
  CommandIcon,
  FilePenIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderIcon,
  FormaGlyph,
  ListIcon,
  ShieldIcon,
} from '@/components/Icons';

interface Props {
  settings: AppSettings;
  conversation: Conversation | null;
  setConversation: (c: Conversation | null) => void;
  persist: (c: Conversation) => Promise<void> | void;
  status: ConnectionStatus;
  onPickWorkspace: () => void;
  skills: Skill[];
  onOpenSkills: () => void;
  picker: PickerProps;
}

function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function makeTitle(text: string, skillName?: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return skillName ? `/${skillName}` : 'New code session';
  return line.length > 48 ? `${line.slice(0, 48)}…` : line;
}

const STEP_ICON: Record<Step['kind'], React.ReactNode> = {
  list: <ListIcon size={13} />,
  read: <FileTextIcon size={13} />,
  write: <FilePlusIcon size={13} />,
  edit: <FilePenIcon size={13} />,
  command: <CommandIcon size={13} />,
};

function StepCard({ step }: { step: Step }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && step.status === 'error') ref.current.open = true;
  }, [step.status]);

  const statusText =
    step.status === 'ok' ? 'Done' : step.status === 'error' ? 'Failed' : step.status === 'denied' ? 'Denied' : 'Waiting';

  return (
    <details ref={ref} className={`step-card step-${step.status}`}>
      <summary className="step-summary">
        <span className="step-icon">{STEP_ICON[step.kind]}</span>
        <span className="step-label" title={step.detail ? `${step.title} — ${step.detail}` : step.title}>
          {step.title}
        </span>
        <span className={`step-status ${step.status}`}>{statusText}</span>
        <svg className="step-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </summary>
      {step.output ? <pre className="step-output">{step.output}</pre> : null}
    </details>
  );
}

export default function CodeView({
  settings,
  conversation,
  setConversation,
  persist,
  status,
  onPickWorkspace,
  skills,
  onOpenSkills,
  picker,
}: Props) {
  const [streaming, setStreaming] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const abortConvRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const workspace = settings.workspace.trim();
  const messages = (conversation?.messages ?? []) as CodeMessage[];
  const pending: PendingCall[] = conversation?.pending ?? [];
  const busy = streaming || resolving;

  // Stop a run that belongs to a different session. A run for the session that just
  // got its id must keep going.
  useEffect(() => {
    stickRef.current = true;
    setNotice(null);
    if (abortRef.current && abortConvRef.current !== (conversation?.id ?? null)) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, [conversation?.id]);

  // Stop any active run when this view unmounts.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  };

  const patchMessage = (conv: Conversation, id: string, fn: (m: CodeMessage) => CodeMessage): Conversation => ({
    ...conv,
    model: settings.model,
    updatedAt: Date.now(),
    messages: conv.messages.map((m) => (m.id === id ? fn(m as CodeMessage) : m)),
  });

  /** Calls /api/code/run and streams events into the given assistant message. */
  const runAgent = useCallback(
    async (base: Conversation, assistantId: string, contents: ProviderMessage[], userText?: string) => {
      let current = base;
      const apply = (fn: (c: Conversation) => Conversation) => {
        current = fn(current);
        setConversation(current);
      };
      setStreaming(true);
      setNotice(null);
      const ac = new AbortController();
      abortRef.current = ac;
      abortConvRef.current = base.id;
      let stopped = false;
      let finishedTurn = false;

      try {
        const res = await fetch('/api/code/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspace,
            model: settings.model,
            temperature: settings.temperature,
            maxOutputTokens: settings.maxOutputTokens,
            systemPrompt: settings.systemPrompt,
            contents,
            userText,
          }),
          signal: ac.signal,
        });

        if (!res.ok || !res.body) {
          let msg = 'The request failed. Try again.';
          try {
            const j = (await res.json()) as { error?: string };
            if (j.error) msg = j.error;
          } catch {
            // ignore
          }
          apply((c) => patchMessage(c, assistantId, (m) => ({ ...m, errorText: msg })));
        } else {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let approvalCalls: PendingCall[] | null = null;

          const handleLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            let ev: {
              type?: string;
              text?: string;
              message?: string;
              step?: Step;
              calls?: PendingCall[];
              contents?: ProviderMessage[];
              pending?: PendingCall[];
            };
            try {
              ev = JSON.parse(trimmed);
            } catch {
              return;
            }
            switch (ev.type) {
              case 'delta':
                if (ev.text) apply((c) => patchMessage(c, assistantId, (m) => ({ ...m, content: m.content + ev.text })));
                break;
              case 'step':
                if (ev.step) {
                  const step = ev.step;
                  apply((c) => patchMessage(c, assistantId, (m) => ({ ...m, steps: [...m.steps, step] })));
                }
                break;
              case 'approval':
                approvalCalls = ev.calls ?? [];
                break;
              case 'info':
                if (ev.text) setNotice(ev.text);
                break;
              case 'stopped':
                stopped = true;
                break;
              case 'error':
                apply((c) => patchMessage(c, assistantId, (m) => ({ ...m, errorText: ev.message || 'Something went wrong.' })));
                break;
              case 'done':
                finishedTurn = true;
                apply((c) => ({
                  ...c,
                  contents: ev.contents ?? c.contents,
                  pending: ev.pending ?? approvalCalls ?? [],
                }));
                break;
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
          apply((c) =>
            patchMessage(c, assistantId, (m) => ({
              ...m,
              errorText: 'Could not reach the local server. Is the app still running?',
            })),
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
      }

      if (stopped && !finishedTurn) {
        // Keep the saved provider conversation valid: add the partial reply as an assistant turn.
        const msg = current.messages.find((m) => m.id === assistantId) as CodeMessage | undefined;
        const partial = msg?.content?.trim() ?? '';
        const contentsNow = current.contents ?? [];
        if (partial) {
          current = {
            ...current,
            contents: [...contentsNow, { role: 'assistant', parts: [{ type: 'text', text: partial }] }],
          };
        }
        if (msg && !partial && msg.steps.length === 0 && !msg.errorText) {
          current = { ...current, messages: current.messages.filter((m) => m.id !== assistantId) };
        }
        setConversation(current);
      }

      await persist(current);
    },
    [persist, setConversation, settings, workspace],
  );

  const send = (raw: string, skill: Skill | null) => {
    const text = raw.trim();
    if ((!text && !skill) || busy || !workspace) return;
    stickRef.current = true;
    const now = Date.now();
    const skillRef = skill ? { name: skill.name, description: skill.description, instructions: skill.instructions } : undefined;
    const userMsg: CodeMessage = { id: uid(), role: 'user', content: text, steps: [], createdAt: now, ...(skillRef ? { skill: skillRef } : {}) };
    const assistantId = uid();
    const assistantMsg: CodeMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      steps: [],
      createdAt: now + 1,
      model: settings.model,
    };
    const base: Conversation = conversation
      ? {
          ...conversation,
          workspace,
          model: settings.model,
          messages: [...messages, userMsg, assistantMsg],
          updatedAt: now,
        }
      : {
          id: uid(),
          title: makeTitle(text, skill?.name),
          mode: 'code',
          model: settings.model,
          workspace,
          messages: [userMsg, assistantMsg],
          contents: [],
          pending: [],
          createdAt: now,
          updatedAt: now,
        };
    setConversation(base);
    const userText = skillRef ? composeSkillPrompt(skillRef, text, 'code') : text;
    void runAgent(base, assistantId, base.contents ?? [], userText);
  };

  const stop = () => {
    abortRef.current?.abort();
  };

  const resolvePending = async (allow: boolean) => {
    if (!conversation || pending.length === 0 || busy) return;
    const calls = pending;
    const now = Date.now();
    const assistantId = uid();
    let current: Conversation = {
      ...conversation,
      pending: [],
      updatedAt: now,
      messages: [
        ...conversation.messages,
        { id: assistantId, role: 'assistant', content: '', steps: [], createdAt: now, model: settings.model },
      ],
    };
    const contents: ProviderMessage[] = [...(conversation.contents ?? [])];
    setConversation(current);
    setResolving(true);
    stickRef.current = true;

    try {
      for (const call of calls) {
        let step: Step;
        let result: ToolResult;
        if (!allow) {
          step = {
            id: call.id,
            kind: call.kind,
            title: call.title,
            detail: call.detail,
            output: 'You denied this step. It did not run.',
            status: 'denied',
          };
          result = { ok: false, output: 'The user denied this action. It did not run. Do not retry it unless the user asks.' };
        } else {
          try {
            const res = await fetch('/api/code/tool', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ workspace, call: { id: call.id, name: call.name, args: call.args } }),
            });
            const data = (await res.json()) as { ok?: boolean; result?: ToolResult; step?: Step; error?: string };
            if (data.step && data.result) {
              step = data.step;
              result = data.result;
            } else {
              result = { ok: false, output: data.error || 'The step could not run.' };
              step = { id: call.id, kind: call.kind, title: call.title, detail: call.detail, output: result.output, status: 'error' };
            }
          } catch {
            result = { ok: false, output: 'Could not reach the local server.' };
            step = { id: call.id, kind: call.kind, title: call.title, detail: call.detail, output: result.output, status: 'error' };
          }
        }
        const stepToAdd = step;
        current = patchMessage(current, assistantId, (m) => ({ ...m, steps: [...m.steps, stepToAdd] }));
        contents.push({
          role: 'user',
          parts: [{ type: 'tool_result', id: call.id, name: call.name, result: { ok: result.ok, output: result.output } }],
        });
        current = { ...current, contents };
        setConversation(current);
      }
    } finally {
      setResolving(false);
    }

    // Continue the agent so it can react to the step results.
    await runAgent(current, assistantId, contents, undefined);
  };

  // ------- No workspace chosen yet -------
  if (!workspace) {
    return (
      <div className="empty-state">
        <div className="empty-kicker">Code</div>
        <h1 className="empty-title">Work on a folder, with every step in view.</h1>
        <p className="empty-note">
          Pick a folder on this PC. The model can list and read files there. It asks for your approval before it writes
          a file or runs a command.
        </p>
        <div className="empty-action">
          <button type="button" className="btn btn-primary" onClick={onPickWorkspace}>
            <FolderIcon size={15} /> Choose a folder
          </button>
        </div>
      </div>
    );
  }

  const lastMessage = messages[messages.length - 1];
  const waitingForFirstStep =
    streaming && lastMessage?.role === 'assistant' && !lastMessage.content && lastMessage.steps.length === 0 && !lastMessage.errorText;

  const placeholder = pending.length
    ? 'Allow or deny the step above to continue…'
    : busy
      ? 'Forma Studio is working…'
      : 'Ask about the files in this workspace';

  return (
    <>
      {messages.length === 0 ? (
        <div className="empty-state">
          <div className="empty-kicker">Code</div>
          <h1 className="empty-title">Ask about the files in this workspace.</h1>
          <p className="empty-note">
            {status.loading
              ? 'Checking your connection to Gemini…'
              : status.connected
                ? 'Reads run right away. Writes and commands wait for your approval.'
                : 'Your key is not connected. Open Settings to add or fix your Gemini API key.'}
          </p>
        </div>
      ) : (
        <div className="scroll-area" ref={scrollRef} onScroll={onScroll}>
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
                <div key={m.id} className="msg assistant">
                  <div className="assistant-avatar" aria-hidden>
                    <FormaGlyph size={16} />
                  </div>
                  <div className="assistant-body">
                    {m.steps.length > 0 && (
                      <div className="steps">
                        {m.steps.map((s, i) => (
                          <StepCard key={`${s.id}-${i}`} step={s} />
                        ))}
                      </div>
                    )}
                    {m.content ? (
                      <Markdown content={m.content} />
                    ) : waitingForFirstStep && m.id === lastMessage?.id && !m.errorText ? (
                      <div className="typing-dots" aria-label="Working">
                        <i />
                        <i />
                        <i />
                      </div>
                    ) : null}
                    {m.errorText && (
                      <div className="error-box" role="alert">
                        <strong>That did not work</strong>
                        {m.errorText}
                      </div>
                    )}
                    {!streaming && m.content && !m.errorText && m.model ? <div className="assistant-meta">{m.model}</div> : null}
                  </div>
                </div>
              ),
            )}

            {pending.length > 0 && (
              <div className="approval-card" role="alertdialog" aria-label="Approval needed">
                <div className="approval-head">
                  <ShieldIcon size={14} /> Needs your approval
                </div>
                {pending.map((call) => (
                  <div className="approval-item" key={call.id}>
                    <div className="approval-title">{call.title}</div>
                    {call.detail && call.detail !== call.title ? <div className="approval-detail">{call.detail}</div> : null}
                    {call.preview ? <pre className="approval-preview">{call.preview}</pre> : null}
                  </div>
                ))}
                <div className="approval-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void resolvePending(false)} disabled={busy}>
                    Deny
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void resolvePending(true)} disabled={busy}>
                    {busy ? 'Working…' : 'Allow'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <Composer
        placeholder={placeholder}
        hint={notice || 'Reads run right away · Writes and commands always wait for your approval'}
        resetKey={conversation?.id ?? 'new-code'}
        streaming={streaming}
        onStop={stop}
        blocked={pending.length > 0}
        onSubmit={(text, skill) => send(text, skill)}
        skills={skills}
        onOpenSkills={onOpenSkills}
        picker={picker}
      />
    </>
  );
}
