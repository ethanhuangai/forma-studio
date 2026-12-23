'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ModelInfo } from '@/lib/provider-types';
import { CheckIcon, ChevronDownIcon, SearchIcon } from '@/components/Icons';

export interface PickerProps {
  model: string;
  models: ModelInfo[];
  loading: boolean;
  connected: boolean;
  error: string | null;
  onSelect: (id: string) => void;
  onOpenSettings: () => void;
}

interface Props extends PickerProps {
  /** Smaller button for use inside the composer. */
  compact?: boolean;
}

function isGeneralGemini(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.startsWith('gemini') &&
    !lower.includes('tts') &&
    !lower.includes('image') &&
    !lower.includes('robotics') &&
    !lower.includes('computer-use') &&
    !lower.includes('deep-research') &&
    !lower.includes('transcribe')
  );
}

export default function ModelPicker({
  model,
  models,
  loading,
  connected,
  error,
  onSelect,
  onOpenSettings,
  compact = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = models.find((m) => m.id === model);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q),
    );
  }, [models, query]);

  const primary = filtered.filter((m) => isGeneralGemini(m.id));
  const others = filtered.filter((m) => !isGeneralGemini(m.id));

  const choose = (id: string) => {
    onSelect(id);
    setOpen(false);
  };

  return (
    <div className="model-picker" ref={rootRef}>
      <button
        type="button"
        className={`model-btn${compact ? ' compact' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Choose a model"
      >
        <span className="model-btn-name">{current?.name ?? (model || 'Choose a model')}</span>
        <ChevronDownIcon size={13} />
      </button>

      {open && (
        <div className="model-popover up" role="listbox" aria-label="Models">
          <div className="model-search">
            <SearchIcon size={15} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models"
              aria-label="Search models"
              spellCheck={false}
            />
          </div>

          <div className="model-list">
            {loading && models.length === 0 && <div className="model-empty">Loading models from Gemini…</div>}

            {!loading && !connected && models.length === 0 && (
              <div className="model-empty">
                {error || 'Not connected to Gemini yet.'}
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setOpen(false);
                      onOpenSettings();
                    }}
                  >
                    Open Settings
                  </button>
                </div>
              </div>
            )}

            {!loading && connected && filtered.length === 0 && (
              <div className="model-empty">No model matches “{query}”.</div>
            )}

            {primary.length > 0 && (
              <>
                <div className="model-group-label">Gemini models</div>
                {primary.map((m) => (
                  <ModelOption key={m.id} m={m} selected={m.id === model} onChoose={choose} />
                ))}
              </>
            )}

            {others.length > 0 && (
              <>
                <div className="model-group-label">Other models</div>
                {others.map((m) => (
                  <ModelOption key={m.id} m={m} selected={m.id === model} onChoose={choose} />
                ))}
              </>
            )}
          </div>

          {connected && (
            <div className="model-foot">
              <span>
                {models.length} model{models.length === 1 ? '' : 's'} available to your key
              </span>
              {current?.outputLimit ? <span>max {current.outputLimit.toLocaleString()} out</span> : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ModelOption({ m, selected, onChoose }: { m: ModelInfo; selected: boolean; onChoose: (id: string) => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={`model-option${selected ? ' selected' : ''}`}
      onClick={() => onChoose(m.id)}
    >
      <div className="model-option-main">
        <div className="model-option-name">{m.name}</div>
        <div className="model-option-id">{m.id}</div>
        {m.description ? <div className="model-option-desc">{m.description}</div> : null}
      </div>
      {selected && <CheckIcon size={15} className="model-check" />}
    </button>
  );
}
