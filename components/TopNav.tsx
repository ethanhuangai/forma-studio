'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ConversationSummary, Mode } from '@/lib/types';
import type { ConnectionStatus } from '@/components/SettingsPanel';
import { usePresence } from '@/lib/use-presence';
import {
  ChatIcon,
  ChevronDownIcon,
  FormaGlyph,
  GearIcon,
  PencilIcon,
  PlusIcon,
  SlashIcon,
  TerminalIcon,
  TrashIcon,
  UsageIcon,
} from '@/components/Icons';

interface Props {
  mode: Mode;
  codeEnabled: boolean;
  onModeChange: (mode: Mode) => void;
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  status: ConnectionStatus;
  onOpenUsage: () => void;
  onOpenSkills: () => void;
  onOpenSettings: () => void;
}

export default function TopNav({
  mode,
  codeEnabled,
  onModeChange,
  conversations,
  activeId,
  onSelect,
  onNew,
  onRename,
  onDelete,
  status,
  onOpenUsage,
  onOpenSkills,
  onOpenSettings,
}: Props) {
  const [recentsOpen, setRecentsOpen] = useState(false);

  const connText = status.loading
    ? 'Checking connection…'
    : status.connected
      ? `Connected · ${status.modelCount} model${status.modelCount === 1 ? '' : 's'}`
      : status.source
        ? 'Key problem'
        : 'No key';

  return (
    <header className="topnav">
      <div className="topnav-left">
        <div className="brand">
          <span className="brand-mark">
            <FormaGlyph size={24} />
          </span>
          <span className="brand-name">Forma</span>
          <span className="brand-sub">Studio</span>
        </div>

        <div className="mode-switch" data-mode={mode} role="group" aria-label="Mode">
          <span className="mode-pill" aria-hidden />
          <button
            type="button"
            aria-current={mode === 'chat' ? 'page' : undefined}
            className={mode === 'chat' ? 'active' : ''}
            onClick={() => onModeChange('chat')}
          >
            <ChatIcon size={14} /> Chat
          </button>
          <button
            type="button"
            aria-current={mode === 'code' ? 'page' : undefined}
            className={mode === 'code' ? 'active' : ''}
            title={codeEnabled ? undefined : 'Code is coming soon'}
            onClick={() => onModeChange('code')}
          >
            <TerminalIcon size={14} /> Code
          </button>
        </div>
      </div>

      <div className="topnav-right">
        {mode === 'chat' && (
          <button type="button" className="topnav-btn topnav-new" onClick={onNew}>
            <PlusIcon size={14} /> New chat
          </button>
        )}

        <RecentsMenu
          open={recentsOpen}
          onOpenChange={setRecentsOpen}
          conversations={conversations}
          activeId={activeId}
          onSelect={(id) => {
            setRecentsOpen(false);
            onSelect(id);
          }}
          onRename={onRename}
          onDelete={onDelete}
        />

        <span className="topnav-sep" aria-hidden />

        <button type="button" className="topnav-btn" onClick={onOpenUsage}>
          <UsageIcon size={14} /> Usage
        </button>
        <button type="button" className="topnav-btn" onClick={onOpenSkills}>
          <SlashIcon size={14} /> Skills
        </button>
        <button type="button" className="topnav-btn" onClick={onOpenSettings}>
          <GearIcon size={14} /> Settings
        </button>

        <div className="topnav-conn" title={status.error ?? connText}>
          <span className={`status-dot ${status.loading ? 'checking' : status.connected ? 'ok' : 'bad'}`} />
          <span className="conn-text">{connText}</span>
        </div>
      </div>
    </header>
  );
}

interface RecentsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
}

function RecentsMenu({ open, onOpenChange, conversations, activeId, onSelect, onRename, onDelete }: RecentsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [originX, setOriginX] = useState(48);
  const rootRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const { mounted, closing } = usePresence(open);

  useEffect(() => {
    if (editingId) {
      const t = setTimeout(() => {
        editRef.current?.focus();
        editRef.current?.select();
      }, 20);
      return () => clearTimeout(t);
    }
  }, [editingId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingId(null);
        onOpenChange(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange]);

  const startEdit = (c: ConversationSummary) => {
    setEditingId(c.id);
    setEditText(c.title);
  };

  const commitEdit = async () => {
    if (!editingId) return;
    const id = editingId;
    const title = editText.trim();
    setEditingId(null);
    const current = conversations.find((c) => c.id === id);
    if (title && title !== current?.title) {
      await onRename(id, title);
    }
  };

  return (
    <div className="recents" ref={rootRef}>
      <button
        type="button"
        className="topnav-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          // Open from the point of the click, not from the corner of the box.
          const rect = rootRef.current?.getBoundingClientRect();
          if (rect) setOriginX(Math.min(300, Math.max(8, e.clientX - rect.left)));
          onOpenChange(!open);
        }}
      >
        Recents
        {conversations.length > 0 ? <span className="recents-count">{conversations.length}</span> : null}
        <ChevronDownIcon size={13} />
      </button>

      {mounted && (
        <div
          className="recents-pop m-menu"
          data-state={closing ? 'closing' : 'open'}
          role="listbox"
          aria-label="Recent chats"
          style={{ '--menu-origin': `${originX}px top` } as CSSProperties}
        >
          <div className="recents-head">Recent chats</div>
          {conversations.length === 0 && (
            <div className="recents-empty">No conversations yet. Your chats are saved on this PC.</div>
          )}
          {conversations.map((c, i) => (
            <div
              key={c.id}
              className={`conv-item m-row m-delay${c.id === activeId ? ' active' : ''}`}
              style={{ '--i': i } as React.CSSProperties}
              role="option"
              aria-selected={c.id === activeId}
              tabIndex={0}
              onClick={() => {
                if (editingId !== c.id) onSelect(c.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && editingId !== c.id) onSelect(c.id);
              }}
              title={c.title}
            >
              {editingId === c.id ? (
                <input
                  ref={editRef}
                  className="conv-rename-input"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={commitEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEdit();
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  aria-label="Conversation title"
                  maxLength={200}
                />
              ) : (
                <>
                  <span className="conv-item-title">{c.title}</span>
                  <span className="conv-item-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      title="Rename"
                      aria-label={`Rename ${c.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        startEdit(c);
                      }}
                    >
                      <PencilIcon size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Delete"
                      aria-label={`Delete ${c.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`Delete “${c.title}”? This cannot be undone.`)) {
                          onDelete(c.id);
                        }
                      }}
                    >
                      <TrashIcon size={13} />
                    </button>
                  </span>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
