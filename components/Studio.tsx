'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  type AppSettings,
  type Conversation,
  type ConversationSummary,
  type Mode,
} from '@/lib/types';
import type { ModelInfo } from '@/lib/provider-types';
import type { Skill } from '@/lib/skills-shared';
import TopNav from '@/components/TopNav';
import ChatView from '@/components/ChatView';
import CodeView from '@/components/CodeView';
import CodeComingSoon from '@/components/CodeComingSoon';
import { CODE_MODE_ENABLED } from '@/lib/features';
import SettingsPanel, { type ConnectionStatus } from '@/components/SettingsPanel';
import UsagePanel from '@/components/UsagePanel';
import SkillsPanel from '@/components/SkillsPanel';
import FolderPicker from '@/components/FolderPicker';
import type { PickerProps } from '@/components/ModelPicker';
import { FolderIcon } from '@/components/Icons';

function loadStoredSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...parsed };
    merged.temperature = Math.min(2, Math.max(0, Number(merged.temperature) || 0));
    merged.maxOutputTokens = Math.min(65536, Math.max(256, Math.round(Number(merged.maxOutputTokens) || DEFAULT_SETTINGS.maxOutputTokens)));
    merged.fontSize = Math.min(19, Math.max(13, Math.round(Number(merged.fontSize) || DEFAULT_SETTINGS.fontSize)));
    merged.theme = merged.theme === 'light' ? 'light' : 'dark';
    if (typeof merged.systemPrompt !== 'string') merged.systemPrompt = '';
    if (typeof merged.workspace !== 'string') merged.workspace = '';
    if (typeof merged.model !== 'string' || !merged.model) merged.model = DEFAULT_SETTINGS.model;
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function folderName(path: string): string {
  const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

type ViewTransition = { ready: Promise<void>; finished: Promise<void> };
type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void | Promise<void>) => ViewTransition;
};

const THEME_REVEAL_MS = 480;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function Studio() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>({
    loading: true,
    connected: false,
    source: null,
    keyHint: null,
    modelCount: 0,
    error: null,
  });
  const [summaries, setSummaries] = useState<ConversationSummary[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [mode, setMode] = useState<Mode>('chat');
  const [chatConv, setChatConv] = useState<Conversation | null>(null);
  const [codeConv, setCodeConv] = useState<Conversation | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // ---- Settings: load once, then save on every change and apply theme/font size ----
  useEffect(() => {
    setSettings(loadStoredSettings());
    setSettingsLoaded(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.style.setProperty('--base-font-size', `${settings.fontSize}px`);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', settings.theme === 'light' ? '#F5F6F7' : '#0F1115');
    if (settingsLoaded) {
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      } catch {
        // storage may be full or blocked; ignore
      }
    }
  }, [settings, settingsLoaded]);

  const updateSettings = useCallback((patch: Partial<AppSettings>, origin?: { x: number; y: number }) => {
    const { theme, ...rest } = patch;

    if (theme && theme !== settingsRef.current.theme) {
      const applyTheme = () => setSettings((prev) => ({ ...prev, ...rest, theme }));
      const root = document.documentElement;
      const doc = document as ViewTransitionDocument;

      // Reduced motion: change at once, no reveal.
      if (prefersReducedMotion()) {
        applyTheme();
        return;
      }

      // A circular reveal of the new theme, grown from the button that was clicked.
      // The browser snapshots the old and new pages; motion.css clips the new one.
      if (typeof doc.startViewTransition === 'function') {
        root.classList.add('theme-vt');
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            root.setAttribute('data-theme', theme);
            applyTheme();
          });
        });
        const x = origin?.x ?? window.innerWidth - 48;
        const y = origin?.y ?? 32;
        transition.ready
          .then(() => {
            const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
            root.animate(
              { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
              { duration: THEME_REVEAL_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
            );
          })
          .catch(() => {
            // The transition was skipped (hidden tab or a newer one); the theme already changed.
          });
        const settle = () => root.classList.remove('theme-vt');
        transition.finished.then(settle, settle);
        return;
      }

      // Fallback without view transitions: a soft colour cross-fade instead of a hard cut.
      // The class goes on first and the layout is flushed, so the browser sees a
      // transition on the old colours before the theme attribute changes.
      root.classList.add('theme-switching');
      void root.offsetHeight;
      window.setTimeout(() => {
        applyTheme();
        window.setTimeout(() => root.classList.remove('theme-switching'), 320);
      }, 20);
      return;
    }

    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // ---- Connection + model list ----
  const refreshModels = useCallback(async () => {
    setStatus((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await fetch('/api/models', { cache: 'no-store' });
      const data = (await res.json()) as {
        connected?: boolean;
        source?: 'env' | 'local' | null;
        keyHint?: string | null;
        models?: ModelInfo[];
        error?: string | null;
      };
      const list = data.models ?? [];
      setModels(list);
      setStatus({
        loading: false,
        connected: !!data.connected,
        source: data.source ?? null,
        keyHint: data.keyHint ?? null,
        modelCount: list.length,
        error: data.error ?? null,
      });
      if (list.length > 0) {
        const current = settingsRef.current.model;
        const currentOk = list.some((m) => m.id === current);
        const preferred =
          list.find((m) => m.id === 'gemini-3.5-flash-lite') ?? list.find((m) => m.id === 'gemini-3.5-flash');
        if (!currentOk) {
          setSettings((prev) => (prev.model === current ? { ...prev, model: (preferred ?? list[0]).id } : prev));
        }
      }
    } catch {
      setStatus({
        loading: false,
        connected: false,
        source: null,
        keyHint: null,
        modelCount: 0,
        error: 'Could not reach the local server. Is the app still running?',
      });
    }
  }, []);

  const loadSummaries = useCallback(async () => {
    try {
      const res = await fetch('/api/conversations', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { conversations?: ConversationSummary[] };
      setSummaries(data.conversations ?? []);
    } catch {
      // ignore
    }
  }, []);

  const loadSkills = useCallback(async () => {
    try {
      const res = await fetch('/api/skills', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { skills?: Skill[] };
      setSkills(data.skills ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshModels();
    void loadSummaries();
    void loadSkills();
  }, [refreshModels, loadSummaries, loadSkills]);

  // Skills may change while the Skills panel is open (or from another tab); reload when it opens.
  useEffect(() => {
    if (skillsOpen) void loadSkills();
  }, [skillsOpen, loadSkills]);

  // ---- Conversations ----
  const persist = useCallback(
    async (conv: Conversation) => {
      try {
        const res = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(conv),
        });
        if (res.ok) await loadSummaries();
      } catch {
        // ignore; the conversation is still in memory
      }
    },
    [loadSummaries],
  );

  const selectConversation = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { conversation?: Conversation };
      const conv = data.conversation;
      if (!conv) return;
      if (conv.mode === 'code') {
        // While Code mode is off, only show the Coming Soon state; the session does not load.
        if (!CODE_MODE_ENABLED) {
          setMode('code');
          return;
        }
        setCodeConv(conv);
        setMode('code');
      } else {
        setChatConv(conv);
        setMode('chat');
      }
    } catch {
      // ignore
    }
  }, []);

  const renameConversation = useCallback(
    async (id: string, title: string) => {
      setChatConv((c) => (c && c.id === id ? { ...c, title } : c));
      setCodeConv((c) => (c && c.id === id ? { ...c, title } : c));
      try {
        await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        });
      } finally {
        await loadSummaries();
      }
    },
    [loadSummaries],
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      setChatConv((c) => (c && c.id === id ? null : c));
      setCodeConv((c) => (c && c.id === id ? null : c));
      try {
        await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } finally {
        await loadSummaries();
      }
    },
    [loadSummaries],
  );

  const changeMode = (next: Mode) => {
    setMode(next);
  };

  const newConversation = () => {
    if (mode === 'chat') setChatConv(null);
    else if (CODE_MODE_ENABLED) setCodeConv(null);
  };

  const selectWorkspace = (path: string) => {
    setFolderOpen(false);
    setSettings((prev) => ({ ...prev, workspace: path }));
    // A code session belongs to one folder, so start fresh if the folder changes.
    setCodeConv((c) => (c && c.workspace !== path ? null : c));
  };

  const picker: PickerProps = useMemo(
    () => ({
      model: settings.model,
      models,
      loading: status.loading,
      connected: status.connected,
      error: status.error,
      onSelect: (id: string) => updateSettings({ model: id }),
      onOpenSettings: () => setSettingsOpen(true),
    }),
    [models, settings.model, status.connected, status.error, status.loading, updateSettings],
  );

  const activeId = mode === 'chat' || !CODE_MODE_ENABLED ? chatConv?.id ?? null : codeConv?.id ?? null;
  const workspace = settings.workspace.trim();
  const visibleSummaries = CODE_MODE_ENABLED ? summaries : summaries.filter((s) => s.mode === 'chat');

  return (
    <div className="app">
      <TopNav
        mode={mode}
        codeEnabled={CODE_MODE_ENABLED}
        onModeChange={changeMode}
        conversations={visibleSummaries}
        activeId={activeId}
        onSelect={(id) => void selectConversation(id)}
        onNew={newConversation}
        onRename={renameConversation}
        onDelete={deleteConversation}
        status={status}
        onOpenUsage={() => setUsageOpen(true)}
        onOpenSkills={() => setSkillsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="main">
        {mode === 'code' && CODE_MODE_ENABLED ? (
          <header className="topbar">
            <div className="topbar-left">
              {workspace ? (
                <button
                  type="button"
                  className="workspace-chip"
                  onClick={() => setFolderOpen(true)}
                  title={`${workspace} — click to change folder`}
                >
                  <FolderIcon size={14} />
                  <span>{folderName(workspace)}</span>
                </button>
              ) : null}
            </div>
          </header>
        ) : null}

        <div className="main-view m-view" key={mode}>
          {mode === 'chat' ? (
            <ChatView
              settings={settings}
              conversation={chatConv}
              setConversation={setChatConv}
              persist={persist}
              status={status}
              skills={skills}
              onOpenSkills={() => setSkillsOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              picker={picker}
            />
          ) : CODE_MODE_ENABLED ? (
            <CodeView
              settings={settings}
              conversation={codeConv}
              setConversation={setCodeConv}
              persist={persist}
              status={status}
              onPickWorkspace={() => setFolderOpen(true)}
              skills={skills}
              onOpenSkills={() => setSkillsOpen(true)}
              picker={picker}
            />
          ) : (
            <CodeComingSoon />
          )}
        </div>
      </main>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdate={updateSettings}
        status={status}
        onKeyChanged={refreshModels}
      />

      <UsagePanel open={usageOpen} onClose={() => setUsageOpen(false)} />

      <SkillsPanel open={skillsOpen} onClose={() => setSkillsOpen(false)} skills={skills} onChanged={setSkills} />

      {CODE_MODE_ENABLED && (
        <FolderPicker
          open={folderOpen}
          initialPath={workspace}
          onClose={() => setFolderOpen(false)}
          onSelect={selectWorkspace}
        />
      )}
    </div>
  );
}
