'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import type { UsageEntry, UsageSummary, UsageTotals } from '@/lib/usage';
import { CloseIcon } from '@/components/Icons';
import { usePresence } from '@/lib/use-presence';
import { tiltLeave, tiltMove } from '@/lib/tilt';

interface Props {
  open: boolean;
  onClose: () => void;
}

const numberFormat = new Intl.NumberFormat('en-US');
const fmt = (n: number) => numberFormat.format(n);

function shortTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function StatCard({ label, sub, totals, index }: { label: string; sub: string; totals: UsageTotals; index: number }) {
  return (
    <div
      className="stat-card tilt-card m-rise m-delay"
      style={{ '--i': index } as CSSProperties}
      onPointerMove={tiltMove}
      onPointerLeave={tiltLeave}
    >
      <div className="stat-label">{label}</div>
      <div className="stat-value">{fmt(totals.tokens)}</div>
      <div className="stat-unit">tokens</div>
      <div className="stat-sub">
        {fmt(totals.requests)} request{totals.requests === 1 ? '' : 's'} · {sub}
      </div>
    </div>
  );
}

function RecentRow({ entry, index }: { entry: UsageEntry; index: number }) {
  return (
    <div className="recent-row m-row m-delay" style={{ '--i': Math.min(8, index) } as CSSProperties}>
      <div className="recent-main">
        <span className="recent-model">{entry.model}</span>
        <span className="recent-meta">
          {entry.mode === 'code' ? 'Code' : 'Chat'} · {shortTime(entry.ts)}
        </span>
      </div>
      <div className="recent-tokens" title={`${fmt(entry.promptTokens)} input + ${fmt(entry.outputTokens)} output`}>
        {fmt(entry.totalTokens)}
        <span>tokens</span>
      </div>
    </div>
  );
}

export default function UsagePanel({ open, onClose }: Props) {
  const [data, setData] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { mounted, closing } = usePresence(open);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/usage', { cache: 'no-store' });
      if (!res.ok) throw new Error('bad status');
      setData((await res.json()) as UsageSummary);
    } catch {
      setError('Could not load usage from the local server. Is the app still running?');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const now = data ? new Date(data.generatedAt) : new Date();
  const monthName = now.toLocaleDateString('en-US', { month: 'long' });
  const maxDay = data ? Math.max(1, ...data.daily.map((d) => d.tokens)) : 1;

  return (
    <div
      className="overlay m-overlay"
      data-state={closing ? 'closing' : 'open'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="settings-panel m-panel" role="dialog" aria-modal="true" aria-label="Usage">
        <div className="panel-head">
          <h2>Usage</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close usage">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="panel-body">
          {loading && !data && <div className="panel-note">Loading usage…</div>}
          {error && <div className="settings-msg error">{error}</div>}

          {data && (
            <>
              <p className="panel-lead">
                Counts come from Gemini&apos;s own response data for each request made on this PC. Nothing is estimated.
              </p>

              <div className="stat-grid">
                <StatCard index={0} label="Today" sub={now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} totals={data.today} />
                <StatCard index={1} label="This week" sub="since Monday" totals={data.week} />
                <StatCard index={2} label="This month" sub={`since ${monthName} 1`} totals={data.month} />
              </div>

              <div className="usage-alltime">
                <span>All time on this PC</span>
                <strong>
                  {fmt(data.all.tokens)} tokens · {fmt(data.all.requests)} request{data.all.requests === 1 ? '' : 's'}
                </strong>
              </div>

              <h3 className="section-title">Last 14 days</h3>
              <div className="usage-chart" role="img" aria-label="Tokens per day for the last 14 days">
                {data.daily.map((d, i) => {
                  const pct = d.tokens > 0 ? Math.max(6, Math.round((d.tokens / maxDay) * 100)) : 0;
                  const isToday = i === data.daily.length - 1;
                  return (
                    <div
                      className="usage-bar-col"
                      key={d.date}
                      title={`${d.weekday} ${d.date}: ${fmt(d.tokens)} tokens · ${fmt(d.requests)} request${d.requests === 1 ? '' : 's'}`}
                    >
                      <div className="usage-bar-track">
                        {d.tokens > 0 ? (
                          <div
                            className={`usage-bar${isToday ? ' today' : ''}`}
                            style={{ height: `${pct}%`, '--i': i } as CSSProperties}
                          />
                        ) : (
                          <div className="usage-bar empty" />
                        )}
                      </div>
                      <div className="usage-bar-label">{d.weekday.slice(0, 1)}</div>
                    </div>
                  );
                })}
              </div>
              {data.all.tokens === 0 && (
                <p className="field-help">No usage yet. Send a chat message, then open this panel again.</p>
              )}

              <h3 className="section-title">By model</h3>
              {data.byModel.length === 0 ? (
                <p className="field-help">No requests yet.</p>
              ) : (
                <div className="model-usage-list">
                  {data.byModel.map((m, i) => (
                    <div className="model-usage-row" key={m.model}>
                      <div className="model-usage-head">
                        <span className="model-usage-name">{m.model}</span>
                        <span className="model-usage-tokens">{fmt(m.tokens)} tokens</span>
                      </div>
                      <div className="model-usage-track">
                        <div
                          className="model-usage-fill"
                          style={{ width: `${Math.max(3, Math.round(m.share * 100))}%`, '--i': i } as CSSProperties}
                        />
                      </div>
                      <div className="model-usage-sub">
                        {fmt(m.requests)} request{m.requests === 1 ? '' : 's'} · {Math.round(m.share * 100)}% of tokens
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <h3 className="section-title">Recent requests</h3>
              {data.recent.length === 0 ? (
                <p className="field-help">No requests yet.</p>
              ) : (
                <div className="recent-list">
                  {data.recent.map((e, i) => (
                    <RecentRow key={e.id} entry={e} index={i} />
                  ))}
                </div>
              )}

              <h3 className="section-title">Rate limits</h3>
              <p className="field-help">
                Google sets the rate limits for your key, and they depend on your key&apos;s tier. This app cannot read
                your tier from the API, so it does not show tier numbers. When Gemini returns a rate-limit error (429),
                Google&apos;s own details appear here.{' '}
                <a href="https://ai.google.dev/gemini-api/docs/rate-limits" target="_blank" rel="noreferrer noopener">
                  Google&apos;s rate limits page
                </a>
              </p>

              {data.rateLimits.length === 0 ? (
                <div className="ratelimit-empty">
                  <span className="status-dot ok" />
                  <span>No rate-limit errors recorded on this PC yet.</span>
                </div>
              ) : (
                <div className="ratelimit-list">
                  {data.rateLimits.map((r) => (
                    <div className="ratelimit-card" key={r.id}>
                      <div className="ratelimit-head">
                        <span className="ratelimit-code">{r.status} rate limited</span>
                        <span className="ratelimit-meta">
                          {r.model} · {shortTime(r.ts)}
                        </span>
                      </div>
                      <div className="ratelimit-message">{r.message}</div>
                      <div className="ratelimit-chips">
                        {r.retryDelay ? <span className="rl-chip">Google asks to retry after {r.retryDelay}</span> : null}
                        {r.quotaId ? (
                          <span className="rl-chip">
                            Quota: {r.quotaId}
                            {r.quotaValue ? ` (limit ${r.quotaValue})` : ''}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
