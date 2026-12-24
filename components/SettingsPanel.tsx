'use client';

import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import type { AppSettings } from '@/lib/types';
import { CloseIcon, MoonIcon, SunIcon } from '@/components/Icons';
import { usePresence } from '@/lib/use-presence';
import { tiltLeave, tiltMove } from '@/lib/tilt';

export interface ConnectionStatus {
  loading: boolean;
  connected: boolean;
  source: 'env' | 'local' | null;
  keyHint: string | null;
  modelCount: number;
  error: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  /** `origin` is the screen point the change came from (used by the theme reveal). */
  onUpdate: (patch: Partial<AppSettings>, origin?: { x: number; y: number }) => void;
  status: ConnectionStatus;
  onKeyChanged: () => Promise<void> | void;
}

function clickOrigin(e: MouseEvent<HTMLButtonElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export default function SettingsPanel({ open, onClose, settings, onUpdate, status, onKeyChanged }: Props) {
  const [keyInput, setKeyInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [maxTokensText, setMaxTokensText] = useState(String(settings.maxOutputTokens));
  const { mounted, closing } = usePresence(open);

  useEffect(() => {
    setMaxTokensText(String(settings.maxOutputTokens));
  }, [settings.maxOutputTokens]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open) setMessage(null);
  }, [open]);

  if (!mounted) return null;

  const saveKey = async () => {
    const key = keyInput.trim();
    if (!key) {
      setMessage({ kind: 'error', text: 'Paste a Gemini API key first.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/key', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; modelCount?: number };
      if (!res.ok || !data.ok) {
        setMessage({ kind: 'error', text: data.error || 'The key could not be saved.' });
      } else {
        setKeyInput('');
        setMessage({
          kind: 'ok',
          text: `Key saved on this PC and verified. ${data.modelCount ?? 0} models are available.`,
        });
        await onKeyChanged();
      }
    } catch {
      setMessage({ kind: 'error', text: 'Could not reach the local server. Is the app still running?' });
    } finally {
      setSaving(false);
    }
  };

  const removeKey = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/key', { method: 'DELETE' });
      if (res.ok) {
        setMessage({ kind: 'ok', text: 'Saved key removed. The app now uses the key from .env, if there is one.' });
        await onKeyChanged();
      } else {
        setMessage({ kind: 'error', text: 'The saved key could not be removed.' });
      }
    } catch {
      setMessage({ kind: 'error', text: 'Could not reach the local server.' });
    } finally {
      setSaving(false);
    }
  };

  const commitMaxTokens = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setMaxTokensText(String(settings.maxOutputTokens));
      return;
    }
    const clamped = Math.min(65536, Math.max(256, Math.round(n)));
    setMaxTokensText(String(clamped));
    onUpdate({ maxOutputTokens: clamped });
  };

  const keyStatusClass = status.loading ? '' : status.connected ? '' : 'bad';
  const keyStatusText = status.loading
    ? 'Checking the key with Gemini…'
    : status.connected
      ? status.source === 'local'
        ? `Connected with the key saved on this PC (${status.keyHint ?? ''}). ${status.modelCount} models available.`
        : `Connected with the key from .env (${status.keyHint ?? ''}). ${status.modelCount} models available.`
      : status.error || 'Not connected.';

  return (
    <div
      className="overlay m-overlay"
      data-state={closing ? 'closing' : 'open'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="settings-panel m-panel" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="panel-head">
          <h2>Settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="panel-body">
          <div
            className="panel-card tilt-card"
            style={{ '--i': 0 } as CSSProperties}
            onPointerMove={tiltMove}
            onPointerLeave={tiltLeave}
          >
            <h3 className="panel-card-title">Connection</h3>

            <div className="field">
              <div className="field-label">Status</div>
              <div className={`key-status ${keyStatusClass}`}>
                <span className={`status-dot ${status.loading ? 'checking' : status.connected ? 'ok' : 'bad'}`} />
                <span>{keyStatusText}</span>
              </div>
            </div>

            <div className="field">
              <div className="field-label">Gemini API key</div>
              <div className="key-row">
                <input
                  type="password"
                  className="text-input"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveKey();
                  }}
                  placeholder="Paste a key from Google AI Studio"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Gemini API key"
                />
                <button type="button" className="btn btn-primary" onClick={saveKey} disabled={saving || !keyInput.trim()}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
              <p className="field-help">
                The key is checked with Gemini, then kept on this PC in <code>data/secrets.json</code>. It stays on the
                server and is never sent to the browser. A saved key replaces the <code>API_KEY</code> from{' '}
                <code>.env</code>.{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer noopener">
                  Get a key
                </a>
              </p>
              {status.source === 'local' && (
                <div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={removeKey} disabled={saving}>
                    Remove saved key
                  </button>
                </div>
              )}
              {message && <div className={`settings-msg ${message.kind}`}>{message.text}</div>}
            </div>
          </div>

          <div
            className="panel-card tilt-card"
            style={{ '--i': 1 } as CSSProperties}
            onPointerMove={tiltMove}
            onPointerLeave={tiltLeave}
          >
            <h3 className="panel-card-title">Generation</h3>

            <div className="field">
              <div className="field-row">
                <label className="field-label" htmlFor="temperature">
                  Temperature
                </label>
                <span className="field-value">{settings.temperature.toFixed(2)}</span>
              </div>
              <input
                id="temperature"
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={settings.temperature}
                onChange={(e) => onUpdate({ temperature: Number(e.target.value) })}
              />
              <p className="field-help">Lower is more focused and predictable. Higher is more varied and creative.</p>
            </div>

            <div className="field">
              <div className="field-row">
                <label className="field-label" htmlFor="max-tokens">
                  Max output tokens
                </label>
                <input
                  id="max-tokens"
                  type="number"
                  className="text-input token-input"
                  min={256}
                  max={65536}
                  step={256}
                  value={maxTokensText}
                  onChange={(e) => setMaxTokensText(e.target.value)}
                  onBlur={(e) => commitMaxTokens(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitMaxTokens((e.target as HTMLInputElement).value);
                  }}
                />
              </div>
              <p className="field-help">The longest reply the model may write. 256 to 65,536 tokens.</p>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="system-prompt">
                System prompt
              </label>
              <textarea
                id="system-prompt"
                className="panel-textarea"
                value={settings.systemPrompt}
                onChange={(e) => onUpdate({ systemPrompt: e.target.value })}
                placeholder="Optional. Tell the model how to behave, for example: answer in short, simple English."
                spellCheck={false}
              />
              <p className="field-help">Added to the built-in instructions for Chat.</p>
            </div>
          </div>

          <div
            className="panel-card tilt-card"
            style={{ '--i': 2 } as CSSProperties}
            onPointerMove={tiltMove}
            onPointerLeave={tiltLeave}
          >
            <h3 className="panel-card-title">Appearance</h3>

            <div className="field">
              <div className="field-label">Theme</div>
              <div className="segmented" role="group" aria-label="Theme" data-value={settings.theme}>
                <span className="seg-pill" aria-hidden />
                <button
                  type="button"
                  className={settings.theme === 'dark' ? 'active' : ''}
                  aria-pressed={settings.theme === 'dark'}
                  onClick={(e) => onUpdate({ theme: 'dark' }, clickOrigin(e))}
                >
                  <MoonIcon size={14} /> Dark
                </button>
                <button
                  type="button"
                  className={settings.theme === 'light' ? 'active' : ''}
                  aria-pressed={settings.theme === 'light'}
                  onClick={(e) => onUpdate({ theme: 'light' }, clickOrigin(e))}
                >
                  <SunIcon size={14} /> Light
                </button>
              </div>
            </div>

            <div className="field">
              <div className="field-row">
                <label className="field-label" htmlFor="font-size">
                  Font size
                </label>
                <span className="field-value">{settings.fontSize}px</span>
              </div>
              <input
                id="font-size"
                type="range"
                min={13}
                max={19}
                step={1}
                value={settings.fontSize}
                onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
              />
              <p className="field-help">Changes the size of text in messages and controls across the app.</p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
