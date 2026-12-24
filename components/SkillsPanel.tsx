'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import type { Skill } from '@/lib/skills-shared';
import { skillNameError } from '@/lib/skills-shared';
import { ArrowLeftIcon, CloseIcon, PencilIcon, PlusIcon, TrashIcon } from '@/components/Icons';
import { usePresence } from '@/lib/use-presence';

interface Props {
  open: boolean;
  onClose: () => void;
  skills: Skill[];
  onChanged: (skills: Skill[]) => void;
}

type View = { mode: 'list' } | { mode: 'form'; editing: Skill | null };

export default function SkillsPanel({ open, onClose, skills, onChanged }: Props) {
  const [view, setView] = useState<View>({ mode: 'list' });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const { mounted, closing } = usePresence(open);

  useEffect(() => {
    if (open) {
      setView({ mode: 'list' });
      setError(null);
      setListError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const startAdd = () => {
    setName('');
    setDescription('');
    setInstructions('');
    setError(null);
    setView({ mode: 'form', editing: null });
  };

  const startEdit = (skill: Skill) => {
    setName(skill.name);
    setDescription(skill.description);
    setInstructions(skill.instructions);
    setError(null);
    setView({ mode: 'form', editing: skill });
  };

  const save = async () => {
    const cleanName = name.trim().replace(/^\//, '').toLowerCase();
    const nameErr = skillNameError(cleanName);
    if (nameErr) {
      setError(nameErr);
      return;
    }
    if (!instructions.trim()) {
      setError('Add instructions for the skill.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const editing = view.mode === 'form' ? view.editing : null;
      const res = await fetch(editing ? `/api/skills/${encodeURIComponent(editing.id)}` : '/api/skills', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName, description: description.trim(), instructions: instructions.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; skills?: Skill[] };
      if (!res.ok || !data.ok) {
        setError(data.error || 'The skill could not be saved.');
        return;
      }
      if (data.skills) onChanged(data.skills);
      setView({ mode: 'list' });
    } catch {
      setError('Could not reach the local server. Is the app still running?');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (skill: Skill) => {
    if (!window.confirm(`Delete the skill “/${skill.name}”? This cannot be undone.`)) return;
    setListError(null);
    try {
      const res = await fetch(`/api/skills/${encodeURIComponent(skill.id)}`, { method: 'DELETE' });
      const data = (await res.json()) as { ok?: boolean; error?: string; skills?: Skill[] };
      if (!res.ok || !data.ok) {
        setListError(data.error || 'The skill could not be deleted.');
        return;
      }
      if (data.skills) onChanged(data.skills);
    } catch {
      setListError('Could not reach the local server.');
    }
  };

  return (
    <div
      className="overlay m-overlay"
      data-state={closing ? 'closing' : 'open'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="settings-panel m-panel" role="dialog" aria-modal="true" aria-label="Skills">
        <div className="panel-head">
          {view.mode === 'form' ? (
            <button type="button" className="icon-btn" onClick={() => setView({ mode: 'list' })} aria-label="Back to skills" title="Back">
              <ArrowLeftIcon size={18} />
            </button>
          ) : null}
          <h2 style={{ flex: 1, marginLeft: view.mode === 'form' ? 4 : 0 }}>
            {view.mode === 'form' ? (view.editing ? 'Edit skill' : 'New skill') : 'Skills'}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close skills">
            <CloseIcon size={18} />
          </button>
        </div>

        {view.mode === 'list' ? (
          <div className="panel-body">
            <p className="panel-lead">
              Skills are short instructions you can call from the message box. Type <code>/</code>, pick a skill, then
              write your message.
            </p>

            <div>
              <button type="button" className="btn btn-secondary" onClick={startAdd}>
                <PlusIcon size={15} /> Add skill
              </button>
            </div>

            {listError && <div className="settings-msg error">{listError}</div>}

            <div className="skill-list">
              {skills.length === 0 && (
                <div className="panel-note">No skills yet. Click “Add skill” to create your first one.</div>
              )}
              {skills.map((s, i) => (
                <div
                  className="skill-card m-row m-delay"
                  key={s.id}
                  style={{ '--i': Math.min(8, i) } as CSSProperties}
                >
                  <div className="skill-card-top">
                    <span className="skill-cmd">/{s.name}</span>
                    <span className="skill-actions">
                      <button type="button" className="icon-btn" title="Edit skill" aria-label={`Edit /${s.name}`} onClick={() => startEdit(s)}>
                        <PencilIcon size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="Delete skill"
                        aria-label={`Delete /${s.name}`}
                        onClick={() => void remove(s)}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </span>
                  </div>
                  <div className="skill-desc">{s.description || 'No description'}</div>
                  <details className="skill-instructions">
                    <summary>Instructions</summary>
                    <pre>{s.instructions}</pre>
                  </details>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="panel-body">
            <div className="field">
              <label className="field-label" htmlFor="skill-name">
                Name (slash command)
              </label>
              <div className="skill-name-row">
                <span className="skill-slash">/</span>
                <input
                  id="skill-name"
                  className="text-input"
                  value={name}
                  onChange={(e) => setName(e.target.value.toLowerCase())}
                  placeholder="tldr"
                  spellCheck={false}
                  autoComplete="off"
                  autoFocus
                />
              </div>
              <p className="field-help">Lowercase letters, numbers, - and _ only. No spaces. Example: /tldr, /review-code.</p>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="skill-desc">
                Short description
              </label>
              <input
                id="skill-desc"
                className="text-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What this skill does, in a few words"
                maxLength={120}
                autoComplete="off"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="skill-instructions">
                Instructions
              </label>
              <textarea
                id="skill-instructions"
                className="panel-textarea skill-textarea"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Tell the model how to answer when this skill is used. For example: Answer in 3 short bullet points, in plain English."
                spellCheck={false}
              />
              <p className="field-help">
                These instructions are sent to the model with the message when you use /{name.trim().replace(/^\//, '').toLowerCase() || 'name'}.
              </p>
            </div>

            {error && <div className="settings-msg error">{error}</div>}

            <div className="skill-form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setView({ mode: 'list' })} disabled={saving}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
                {saving ? 'Saving…' : view.editing ? 'Save changes' : 'Add skill'}
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
