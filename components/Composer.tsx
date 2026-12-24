'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Skill } from '@/lib/skills-shared';
import { parseSlashInput } from '@/lib/skills-shared';
import ModelPicker, { type PickerProps } from '@/components/ModelPicker';
import { SendIcon, StopIcon } from '@/components/Icons';

interface Props {
  placeholder: string;
  hint?: ReactNode;
  /** Change this key (for example the conversation id) to clear the draft. */
  resetKey: string;
  streaming: boolean;
  onStop: () => void;
  /** Block submit while true (for example while a code approval is pending). */
  blocked?: boolean;
  onSubmit: (text: string, skill: Skill | null) => void;
  skills: Skill[];
  onOpenSkills: () => void;
  picker: PickerProps;
}

export default function Composer({
  placeholder,
  hint,
  resetKey,
  streaming,
  onStop,
  blocked = false,
  onSubmit,
  skills,
  onOpenSkills,
  picker,
}: Props) {
  const [value, setValue] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [menuDismissed, setMenuDismissed] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Clear the draft when the user switches conversation or starts a new one.
  useEffect(() => {
    setValue('');
    setMenuDismissed(false);
    setHighlight(0);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }, [resetKey]);

  // Auto-resize the textarea.
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 220)}px`;
  }, [value]);

  const parsed = useMemo(() => parseSlashInput(value), [value]);
  const command = parsed?.command ?? '';
  const hasArgs = !!parsed && parsed.rest.length > 0;
  const activeSkill = useMemo(() => {
    if (!parsed || !parsed.command) return null;
    return skills.find((s) => s.name === parsed.command) ?? null;
  }, [parsed, skills]);

  // The menu opens while the user types a /command with no space yet.
  const menuOpen = !!parsed && !hasArgs && !menuDismissed;

  const matches = useMemo(() => {
    if (!command) return skills;
    const q = command.toLowerCase();
    const starts = skills.filter((s) => s.name.toLowerCase().startsWith(q));
    const contains = skills.filter(
      (s) => !s.name.toLowerCase().startsWith(q) && (s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)),
    );
    return [...starts, ...contains];
  }, [skills, command]);

  useEffect(() => {
    setHighlight((h) => (matches.length === 0 ? 0 : Math.min(h, matches.length - 1)));
  }, [matches.length]);

  const pickSkill = useCallback((skill: Skill) => {
    setValue(`/${skill.name} `);
    // Close the menu after picking so the user can type the message; typing reopens it only for a new /command.
    setMenuDismissed(true);
    setHighlight(0);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      const end = ta.value.length;
      ta.setSelectionRange(end, end);
    });
  }, []);

  const submit = useCallback(() => {
    const text = value.trim();
    if (!text || streaming || blocked) return;
    const p = parseSlashInput(text);
    if (p && !p.command) return; // just "/"
    let skill: Skill | null = null;
    let messageText = text;
    if (p && p.command) {
      const found = skills.find((s) => s.name === p.command);
      if (found) {
        skill = found;
        messageText = p.rest.trim();
      }
    }
    onSubmit(messageText, skill);
    setValue('');
    setMenuDismissed(false);
    setHighlight(0);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [blocked, onSubmit, skills, streaming, value]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;

    if (menuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (matches.length) setHighlight((h) => (h + 1) % matches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (matches.length) setHighlight((h) => (h - 1 + matches.length) % matches.length);
        return;
      }
      if (e.key === 'Tab' && matches.length > 0) {
        e.preventDefault();
        pickSkill(matches[Math.min(highlight, matches.length - 1)]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuDismissed(true);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        if (matches.length > 0) {
          e.preventDefault();
          pickSkill(matches[Math.min(highlight, matches.length - 1)]);
          return;
        }
        // No skill matches: send as a normal message.
        e.preventDefault();
        submit();
        return;
      }
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const trimmed = value.trim();
  const onlySlash = !!parsed && !parsed.command && !hasArgs;
  const canSend = trimmed.length > 0 && !onlySlash && !streaming && !blocked;

  return (
    <div className="composer-wrap">
      <div className="composer-shell">
        {menuOpen && (
          <div className="slash-menu m-menu" role="listbox" aria-label="Skills">
            <div className="slash-menu-head">Skills</div>
            {matches.length === 0 ? (
              <div className="slash-empty">
                <span>{command ? `No skill matches “/${command}”.` : 'No skills yet.'}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setMenuDismissed(true);
                    onOpenSkills();
                  }}
                >
                  {skills.length === 0 ? 'Add a skill' : 'Manage skills'}
                </button>
              </div>
            ) : (
              <>
                {matches.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={i === highlight}
                    style={{ '--i': Math.min(8, i) } as CSSProperties}
                    className={`slash-item m-row m-delay${i === highlight ? ' highlighted' : ''}`}
                    onMouseEnter={() => setHighlight(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickSkill(s);
                    }}
                  >
                    <span className="slash-item-name">/{s.name}</span>
                    <span className="slash-item-desc">{s.description || 'Custom skill'}</span>
                  </button>
                ))}
                <div className="slash-menu-foot">
                  <span>↑↓ to move · Enter to pick · Esc to close</span>
                  <button
                    type="button"
                    className="slash-manage"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setMenuDismissed(true);
                      onOpenSkills();
                    }}
                  >
                    Manage skills
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className={`composer${activeSkill ? ' has-skill' : ''}`}>
          {activeSkill && (
            <div className="composer-skill-chip" title={activeSkill.description}>
              <span className="composer-skill-label">Skill</span>
              <code>/{activeSkill.name}</code>
              {activeSkill.description ? <span className="composer-skill-desc">{activeSkill.description}</span> : null}
            </div>
          )}
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setMenuDismissed(false);
              setHighlight(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            rows={1}
            aria-label="Message"
            spellCheck={false}
            autoFocus
          />
          <div className="composer-bar">
            <ModelPicker {...picker} compact />
            <div className="composer-spacer" />
            {streaming ? (
              <button type="button" className="send-btn stop" onClick={onStop} title="Stop generating" aria-label="Stop generating">
                <StopIcon size={13} />
              </button>
            ) : (
              <button
                type="button"
                className="send-btn"
                onClick={submit}
                disabled={!canSend}
                title="Send"
                aria-label="Send message"
              >
                <SendIcon size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
      {hint ? <div className="composer-hint">{hint}</div> : null}
    </div>
  );
}
