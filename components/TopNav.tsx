'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { ConversationSummary, Mode } from '@/lib/types';
import type { ConnectionStatus } from '@/components/SettingsPanel';
import { usePresence } from '@/lib/use-presence';
import { makeSnippet, matchesAll, searchTerms, splitByTerms } from '@/lib/search-text';
import {
  ChatIcon,
  ChevronDownIcon,
  CloseIcon,
  FormaGlyph,
  GearIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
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
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [originX, setOriginX] = useState(48);
  const rootRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;
  const editingRef = useRef(editingId);
  editingRef.current = editingId;
  const autoFocusRef = useRef(false);
  const { mounted, closing } = usePresence(open);

  const terms = useMemo(() => searchTerms(query), [query]);
  const searching = terms.length > 0;
  const results = useMemo(() => {
    if (terms.length === 0) return conversations;
    return conversations.filter((c) => matchesAll(`${c.title}\n${c.searchText ?? c.preview ?? ''}`, terms));
  }, [conversations, terms]);
  // Arrow-key cursor. -1 means no row is picked yet.
  const kbIndex = activeIndex >= 0 && activeIndex < results.length ? activeIndex : -1;

  // Each fresh open starts clean. When the menu was opened from the keyboard, put
  // the caret in the search field so typing filters right away.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(-1);
    setEditingId(null);
    if (!autoFocusRef.current) return;
    autoFocusRef.current = false;
    const t = setTimeout(() => {
      searchRef.current?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [open]);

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
      if (e.key !== 'Escape') return;
      // Escape first leaves a rename, then clears the search, then closes the menu.
      if (editingRef.current) {
        setEditingId(null);
        return;
      }
      if (queryRef.current) {
        setQuery('');
        setActiveIndex(-1);
        return;
      }
      onOpenChange(false);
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

  const changeQuery = (value: string) => {
    setQuery(value);
    setActiveIndex(value.trim() ? 0 : -1);
  };

  const onSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length === 0) return;
      setActiveIndex((i) => {
        const at = i >= 0 && i < results.length ? i : -1;
        return at + 1 >= results.length ? 0 : at + 1;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length === 0) return;
      setActiveIndex((i) => {
        const at = i >= 0 && i < results.length ? i : 0;
        return at <= 0 ? results.length - 1 : at - 1;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = kbIndex >= 0 ? results[kbIndex] : searching ? results[0] : null;
      if (target) {
        onOpenChange(false);
        onSelect(target.id);
      }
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
          // Open from the point of the click, or from the middle of the button for the keyboard.
          const rootRect = rootRef.current?.getBoundingClientRect();
          const btnRect = e.currentTarget.getBoundingClientRect();
          const fromKeyboard = e.detail === 0;
          if (rootRect) {
            const x = fromKeyboard ? btnRect.left + btnRect.width / 2 - rootRect.left : e.clientX - rootRect.left;
            setOriginX(Math.min(300, Math.max(8, x)));
          }
          if (!open) autoFocusRef.current = fromKeyboard;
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
          <div className="recents-head">
            <span>Recent chats</span>
            {conversations.length > 0 && (
              <span className="recents-head-count">
                {searching ? `${results.length} of ${conversations.length}` : conversations.length}
              </span>
            )}
          </div>

          {conversations.length > 0 && (
            <div className="recents-search">
              <SearchIcon size={14} />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => changeQuery(e.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder="Search chats"
                aria-label="Search chats"
                autoComplete="off"
                spellCheck={false}
              />
              {query ? (
                <button
                  type="button"
                  className="recents-search-clear"
                  aria-label="Clear search"
                  title="Clear search"
                  onClick={() => {
                    setQuery('');
                    setActiveIndex(-1);
                    searchRef.current?.focus();
                  }}
                >
                  <CloseIcon size={12} />
                </button>
              ) : null}
            </div>
          )}

          <div className="recents-scroll">
            {conversations.length === 0 && (
              <div className="recents-empty">No conversations yet. Your chats are saved on this PC.</div>
            )}
            {conversations.length > 0 && results.length === 0 && (
              <div className="recents-empty recents-no-match">No chats match “{query.trim()}”.</div>
            )}
            {results.map((c, i) => {
              const snippet = searching ? makeSnippet(c.searchText ?? c.preview ?? '', terms) : null;
              return (
                <div
                  key={c.id}
                  className={`conv-item m-row m-delay${c.id === activeId ? ' active' : ''}${
                    i === kbIndex ? ' kb-active' : ''
                  }`}
                  style={{ '--i': Math.min(i, 8) } as CSSProperties}
                  role="option"
                  aria-selected={c.id === activeId}
                  tabIndex={0}
                  onMouseEnter={() => setActiveIndex(i)}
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
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingId(null);
                        }
                      }}
                      aria-label="Conversation title"
                      maxLength={200}
                    />
                  ) : (
                    <>
                      <span className="conv-item-main">
                        <span className="conv-item-title">
                          <Highlight text={c.title} terms={terms} />
                        </span>
                        {snippet && (
                          <span className="conv-snippet">
                            <Highlight text={snippet} terms={terms} />
                          </span>
                        )}
                      </span>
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** Wraps every search hit in a quiet blue mark. */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  return (
    <>
      {splitByTerms(text, terms).map((part, i) =>
        part.hit ? (
          <mark key={i} className="search-hit">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}
