'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowUpIcon, CloseIcon, FolderIcon } from '@/components/Icons';

interface Entry {
  name: string;
  path: string;
  hidden?: boolean;
}

interface ListResponse {
  path: string | null;
  parent: string | null;
  home: string;
  homeName: string;
  entries: Entry[];
  isRootList?: boolean;
  error?: string;
}

interface Props {
  open: boolean;
  initialPath: string;
  onClose: () => void;
  onSelect: (path: string) => void;
}

export default function FolderPicker({ open, initialPath, onClose, onSelect }: Props) {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (path?: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = path ? `/api/fs/list?path=${encodeURIComponent(path)}` : '/api/fs/list';
      const res = await fetch(url);
      const json = (await res.json()) as ListResponse;
      if (!res.ok) {
        setError(json.error || 'This folder cannot be opened.');
        return;
      }
      setData(json);
    } catch {
      setError('Could not read folders from the local server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const boot = async () => {
      if (initialPath) {
        try {
          const res = await fetch(`/api/fs/list?path=${encodeURIComponent(initialPath)}`);
          if (res.ok) {
            const json = (await res.json()) as ListResponse;
            if (!cancelled) setData(json);
            return;
          }
        } catch {
          // fall through to the home folder
        }
      }
      try {
        const res = await fetch('/api/fs/list');
        const json = (await res.json()) as ListResponse;
        if (cancelled) return;
        if (json.home) {
          const homeRes = await fetch(`/api/fs/list?path=${encodeURIComponent(json.home)}`);
          const homeJson = (await homeRes.json()) as ListResponse;
          if (!cancelled) setData(homeRes.ok ? homeJson : json);
        } else {
          setData(json);
        }
      } catch {
        if (!cancelled) setError('Could not read folders from the local server.');
      }
    };
    boot();
    return () => {
      cancelled = true;
    };
  }, [open, initialPath]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isRootList = !!data?.isRootList || !data?.path;
  const canSelect = !!data?.path;

  return (
    <div className="overlay center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Choose a workspace folder">
        <div className="modal-head">
          <h3>Choose a workspace folder</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close folder picker">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="modal-path">
          <button
            type="button"
            className="icon-btn"
            title="Up one folder"
            aria-label="Up one folder"
            disabled={loading || isRootList}
            onClick={() => (data?.parent ? load(data.parent) : load())}
            style={{ opacity: isRootList ? 0.35 : 1 }}
          >
            <ArrowUpIcon size={16} />
          </button>
          <code title={data?.path ?? 'Drives'}>{data?.path ?? 'This PC'}</code>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => load()} disabled={loading}>
            Home
          </button>
        </div>

        <div className="folder-list">
          {loading && <div className="folder-empty">Loading folders…</div>}
          {!loading && error && <div className="folder-empty">{error}</div>}
          {!loading && !error && data && data.entries.length === 0 && (
            <div className="folder-empty">No subfolders here. You can select this folder.</div>
          )}
          {!loading &&
            !error &&
            data?.entries.map((entry) => (
              <button
                key={entry.path}
                type="button"
                className={`folder-row${entry.hidden ? ' hidden-folder' : ''}`}
                onClick={() => load(entry.path)}
              >
                <FolderIcon size={16} />
                <span>{entry.name}</span>
              </button>
            ))}
        </div>

        <div className="modal-foot">
          <div className="modal-foot-info" title={data?.path ?? ''}>
            {canSelect ? data?.path : 'Open a drive or folder to select it.'}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canSelect}
              onClick={() => {
                if (data?.path) onSelect(data.path);
              }}
            >
              Use this folder
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
