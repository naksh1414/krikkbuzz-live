'use client';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useUser } from '@krik/shared';
import { ago, compact, fmtDuration, fmtTime, fmtUsd, isStale, oversLabel, pct, sparkPoints } from './format';
import { failed, type Activity, type AiStatus, type Overview, type Provider, type Soft } from './types';
import { useAdminData, type History } from './useAdminData';

const LOGIN = '/login?next=/admin';
const SECTIONS = [['system', 'System'], ['live', 'Live'], ['ai', 'AI & credits'], ['fallbacks', 'Fallbacks'], ['activity', 'Activity']] as const;

export function AdminDashboard() {
  const user = useUser();
  const isAdmin = user?.role === 'admin';
  const { data, errors, history, denied, failures, updatedAt, busy, refresh } = useAdminData(isAdmin);

  useEffect(() => { if (user === null || denied === 401) location.replace(LOGIN); }, [user, denied]);

  if (user === undefined) return <p className="muted" role="status">Checking your session…</p>;
  if (user === null || denied === 401) return <p className="muted" role="status">Redirecting to <a href={LOGIN}>log in</a>…</p>;
  if (!isAdmin || denied === 403) {
    return (
      <div className="card empty" role="alert">
        <h1>Admins only</h1>
        <p>This page is for the site administrator. You are logged in as {user.name}.</p>
        <a className="btn secondary sm" href="/">Back to matches</a>
      </div>
    );
  }

  return (
    <div className="stack-lg admin">
      <header className="stack-sm">
        <div className="row-between">
          <h1>Admin</h1>
          <button type="button" className="btn secondary sm" onClick={refresh} disabled={busy}>{busy ? 'Refreshing…' : 'Refresh'}</button>
        </div>
        <div className="muted small row">
          <span role="status" aria-live="polite">{failures ? `Refresh failing (${failures} in a row), retrying with backoff` : updatedAt ? 'Auto-refresh every 5 s, paused while this tab is hidden' : 'Loading…'}</span>
          {updatedAt && <span>Updated <Ago at={updatedAt} /></span>}
          <a className="btn ghost sm" href="/api/health">API health</a>
        </div>
        {failures > 0 && updatedAt && <p className="alert warn" role="alert"><Icon s="!" /> Data may be stale: last good refresh <Ago at={updatedAt} />.</p>}
      </header>
      <nav aria-label="Admin sections" className="tabs admin-tabs">
        {SECTIONS.map(([id, l]) => <a key={id} className="tab" href={`#${id}`}>{l}</a>)}
      </nav>
      <SystemSection o={data.overview} error={errors.overview} />
      <LiveSection o={data.overview} error={errors.overview} />
      <AiSection a={data.ai} error={errors.ai} history={history} />
      <FallbackSection a={data.ai} />
      <ActivitySection a={data.activity} error={errors.activity} />
    </div>
  );
}

/** own 1 s timer so only this text re-renders, not the dashboard */
function Ago({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <time className="num" dateTime={new Date(at).toISOString()}>{ago((now - at) / 1000)}</time>;
}

const Icon = ({ s }: { s: string }) => <span aria-hidden="true" className="icon-txt">{s}</span>;

function Section({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="stack-sm admin-section">
      <div className="row-between wrap"><h2 id={`${id}-h`}>{title}</h2>{note && <span className="muted small">{note}</span>}</div>
      {children}
    </section>
  );
}

/** first load: skeleton; a later failure keeps the old numbers and says so */
function State({ ready, error, children }: { ready: boolean; error?: string; children: ReactNode }) {
  if (!ready && error) return <p className="alert error" role="alert">Could not load: {error}</p>;
  if (!ready) return <div className="card stack-sm" aria-hidden="true"><span className="skeleton" style={{ width: '40%' }} /><span className="skeleton" /></div>;
  return <>{error && <p className="alert warn"><Icon s="!" /> Showing the last good data: {error}</p>}{children}</>;
}

const Unavailable = () => <p className="alert warn"><Icon s="!" /> This section is unavailable right now.</p>;

function Badge({ tone, icon, children }: { tone: 'success' | 'warn' | 'neutral'; icon: string; children: ReactNode }) {
  return <span className={`badge ${tone}`}><Icon s={icon} />{children}</span>;
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card tight stat">
      <span className="muted small">{label}</span>
      <strong className="num stat-value">{value}</strong>
      {sub && <span className="muted small">{sub}</span>}
    </div>
  );
}

const TOTALS: Record<string, string> = { fans: 'Fans', admins: 'Admins', balls: 'Balls', chatMessages: 'Chat messages', predictions: 'Predictions', summaries: 'Innings summaries', idempotencyKeys: 'Idempotency keys' };

function SystemSection({ o, error }: { o?: Overview; error?: string }) {
  return (
    <Section id="system" title="System" note="Counted here, this API process">
      <State ready={!!o} error={error}>
        {o && (
          <>
            <div className="stat-grid">
              <Stat label="Uptime" value={fmtDuration(o.system.uptimeSec)} sub={`Node ${o.system.node}`} />
              <Stat label="Memory (RSS)" value={`${o.system.memoryMb.rss} MB`} sub={`Heap ${o.system.memoryMb.heapUsed} of ${o.system.memoryMb.heapTotal} MB (${pct(o.system.memoryMb.heapUsed, o.system.memoryMb.heapTotal)}%)`} />
              <Stat label="Event loop lag (p99)" value={`${o.system.eventLoopLagMs.p99} ms`} sub={`mean ${o.system.eventLoopLagMs.mean} ms`} />
              <Stat label="Database round trip" value={failed(o.db) ? 'Down' : `${o.db.latencyMs} ms`}
                sub={failed(o.db) ? <Badge tone="warn" icon="!">Unavailable</Badge> : <Badge tone="success" icon="✓">Connected</Badge>} />
              <Stat label="WebSocket clients" value={compact(o.websockets.total)} sub={`${Object.keys(o.websockets.perMatch).length} match rooms`} />
            </div>
            {failed(o.totals) ? <Unavailable /> : (
              <dl className="totals card tight">
                {Object.entries(o.totals).map(([k, v]) => (
                  <div key={k}><dt className="muted small">{TOTALS[k] ?? k}</dt><dd className="num" title={v.toLocaleString()}>{compact(v)}</dd></div>
                ))}
              </dl>
            )}
          </>
        )}
      </State>
    </Section>
  );
}

function LiveSection({ o, error }: { o?: Overview; error?: string }) {
  return (
    <Section id="live" title="Live matches" note="Last ball age counted since the API started">
      <State ready={!!o} error={error}>
        {o && (failed(o.live) ? <Unavailable /> : !o.live.length ? <div className="empty"><strong>No live matches</strong></div> : (
          <div className="card flush scroll-x">
            <table className="table stack-table">
              <caption className="sr-only">Live matches with score, last ball age and connected clients</caption>
              <thead><tr><th scope="col">Match</th><th scope="col">Score</th><th scope="col">Last ball</th><th scope="col" className="r">Ball seq</th><th scope="col" className="r">Cycle</th><th scope="col" className="r">Archived</th><th scope="col" className="r">WS clients</th></tr></thead>
              <tbody>
                {o.live.map((m) => {
                  const stale = isStale(m.id, m.lastBallAgeSec);
                  const name = m.teamA && m.teamB ? `${m.teamA} v ${m.teamB}` : m.title;
                  return (
                    <tr key={m.id}>
                      <td data-label="Match"><span className="stack-xs cell-main"><strong className="truncate" title={name}>{name}</strong><span className="muted small mono truncate" title={m.id}>{m.id}</span></span></td>
                      <td data-label="Score" className="num">{m.seq ? <>{m.runs}/{m.wickets} <span className="muted">({oversLabel(m.over, m.ballInOver)} ov, inns {m.innings})</span></> : 'Not started'}</td>
                      <td data-label="Last ball">{m.lastBallAgeSec == null ? <span className="muted">Not seen yet</span>
                        : <span className="row nowrap num">{ago(m.lastBallAgeSec)}{stale ? <Badge tone="warn" icon="!">Stale</Badge> : <Badge tone="success" icon="✓">OK</Badge>}</span>}</td>
                      <td data-label="Ball seq" className="r num">{m.seq ?? '–'}</td>
                      <td data-label="Cycle" className="r num">{m.cycle ?? '–'}</td>
                      <td data-label="Archived" className="r num">{m.archives}</td>
                      <td data-label="WS clients" className="r num">{m.wsClients}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </State>
    </Section>
  );
}

function Spark({ values, label, unit }: { values: (number | null)[]; label: string; unit: string }) {
  const pts = sparkPoints(values, 100, 24);
  const last = [...values].reverse().find((v) => v != null);
  return (
    <div className="spark">
      <span className="muted small">{label}</span>
      {pts ? <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} /></svg> : <span className="spark-empty" aria-hidden="true" />}
      <span className="num small">{last == null ? '–' : `${last} ${unit}`}</span>
    </div>
  );
}

function Bar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const p = pct(used, limit);
  return (
    <div className="stack-xs">
      <div className="row-between small wrap"><span>{label}</span><span className="num">{used} of {limit} requests · {p}%{p >= 80 && <> <Badge tone="warn" icon="!">High</Badge></>}</span></div>
      <div className={`bar${p >= 80 ? ' high' : ''}`} aria-hidden="true"><span style={{ width: `${p}%` }} /></div>
    </div>
  );
}

function ProviderCard({ p, h }: { p: Provider; h?: History[string] }) {
  const c = p.calls;
  return (
    <article className="card tight stack-sm provider" aria-labelledby={`p-${p.name}`}>
      <div className="row-between wrap">
        <h3 id={`p-${p.name}`}>{p.name}</h3>
        {!p.configured ? <Badge tone="neutral" icon="○">No key</Badge> : !p.inChain ? <Badge tone="neutral" icon="○">Not in chain</Badge>
          : p.circuit === 'open' ? <Badge tone="warn" icon="!">Circuit open, {p.circuitClosesInSec} s</Badge> : <Badge tone="success" icon="✓">Circuit closed</Badge>}
      </div>
      <p className="muted small mono truncate" title={p.model}>{p.model}</p>
      {p.budget ? (
        <div className="stack-sm">
          <span className="small muted">Our request budget (counted here)</span>
          <Bar label="Last 60 s" used={p.budget.minute.used} limit={p.budget.minute.limit} />
          <Bar label="Last 24 h" used={p.budget.day.used} limit={p.budget.day.limit} />
          {h && <div className="spark-row"><Spark values={h.minute} label="Used per minute" unit="req" /><Spark values={h.latency} label="Latency per poll" unit="ms" /></div>}
        </div>
      ) : <p className="muted small">No budget: this provider is not active.</p>}
      <dl className="kv small">
        <dt>Calls (ok / failed)</dt><dd className="num">{c ? `${compact(c.calls)} (${compact(c.ok)} / ${compact(c.fail)})` : '0'}</dd>
        <dt>Success rate</dt><dd className="num">{c?.calls ? `${pct(c.ok, c.calls)}%` : '–'}</dd>
        <dt>429s · timeouts</dt><dd className="num">{c ? `${c.rateLimited} · ${c.timeouts}` : '0 · 0'}</dd>
        <dt>Refused by our budget</dt><dd className="num">{c?.budgetRefused ?? 0}</dd>
        <dt>Avg latency since boot</dt><dd className="num">{c?.avgLatencyMs != null ? `${compact(c.avgLatencyMs)} ms` : '–'}</dd>
        <dt>Last error</dt><dd>{c?.lastError ? `${c.lastError.kind.replace('_', ' ')}, ${fmtTime(c.lastError.at)}` : 'None'}</dd>
      </dl>
      {p.rateLimitHeaders && (
        <details className="small">
          <summary>Rate-limit headers (provider reported, {fmtTime(p.rateLimitHeaders.at)})</summary>
          <dl className="kv">{Object.entries(p.rateLimitHeaders.values).map(([k, v]) => <Fragment key={k}><dt className="mono">{k.replace('x-ratelimit-', '')}</dt><dd className="num">{v}</dd></Fragment>)}</dl>
        </details>
      )}
      {p.credits && <CreditsBox c={p.credits} />}
    </article>
  );
}

function CreditsBox({ c }: { c: NonNullable<Provider['credits']> }) {
  if (failed(c) || c.status === 'unavailable') return <p className="alert warn small"><Icon s="!" /> Credits (provider reported): unavailable{!failed(c) && c.reason ? `, ${c.reason}` : ''}.</p>;
  return (
    <div className="credits stack-xs">
      <span className="small muted">Credits, provider reported (checked {fmtTime(c.checkedAt)}, cached 60 s)</span>
      <dl className="kv small">
        <dt>Remaining</dt><dd className="num">{c.limitRemaining == null ? 'No limit set' : fmtUsd(c.limitRemaining)}</dd>
        <dt>Limit</dt><dd className="num">{c.limit == null ? 'None' : fmtUsd(c.limit)}</dd>
        <dt>Spent total · today</dt><dd className="num">{fmtUsd(c.usage)} · {fmtUsd(c.usageDaily)}</dd>
        <dt>Free tier</dt><dd>{c.isFreeTier == null ? '–' : c.isFreeTier ? 'Yes' : 'No'}</dd>
      </dl>
    </div>
  );
}

function AiSection({ a, error, history }: { a?: AiStatus; error?: string; history: History }) {
  return (
    <Section id="ai" title="AI providers and credits" note={a?.lastUsed ? `Last answer from ${a.lastUsed}` : undefined}>
      <p className="muted small">Groq and Gemini free tiers have no balance API, so their numbers are our own budget, counted here since boot. Only OpenRouter reports real credit.</p>
      <State ready={!!a} error={error}>
        {a && <div className="grid3">{a.providers.map((p) => <ProviderCard key={p.name} p={p} h={history[p.name]} />)}</div>}
      </State>
    </Section>
  );
}

const FEATURES: [string, string][] = [['commentary', 'Ball commentary'], ['overSummary', 'Over summary'], ['summary', 'Innings summary'], ['ask', 'Ask the match'], ['moderation', 'Chat moderation']];

function FallbackSection({ a }: { a?: AiStatus }) {
  if (!a) return null;
  return (
    <Section id="fallbacks" title="Fallbacks and grounding" note="Counted here since boot">
      <div className="card flush scroll-x">
        <table className="table">
          <caption className="sr-only">How often each feature used its template fallback or rejected an answer with numbers not in the data</caption>
          <thead><tr><th scope="col">Feature</th><th scope="col" className="r">Template used (AI failed)</th><th scope="col" className="r">Rejected (ungrounded)</th></tr></thead>
          <tbody>
            {FEATURES.map(([k, l]) => (
              <tr key={k}><td>{l}</td><td className="r num">{compact(a.fallbacks[k] ?? 0)}</td><td className="r num">{k === 'moderation' ? 'n/a' : compact(a.groundingRejected[k] ?? 0)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function List<T>({ v, empty, children }: { v: Soft<T[]>; empty: string; children: (rows: T[]) => ReactNode }) {
  if (failed(v)) return <Unavailable />;
  if (!v.length) return <p className="muted small">{empty}</p>;
  return <>{children(v)}</>;
}

function ActivitySection({ a, error }: { a?: Activity; error?: string }) {
  return (
    <Section id="activity" title="Activity">
      <State ready={!!a} error={error}>
        {a && (
          <div className="activity-grid">
            <div className="card tight stack-sm">
              <h3>Recent signups</h3>
              <List v={a.signups} empty="No users yet.">
                {(rows) => (
                  <ul className="plain small rows">
                    {rows.slice(0, 10).map((u) => <li key={u.id} className="row-between"><span className="mono truncate" title={u.email}>{u.email}</span><span className="muted nowrap">{u.role} · {fmtTime(u.at)}</span></li>)}
                  </ul>
                )}
              </List>
            </div>
            <div className="card tight stack-sm">
              <h3>Chat moderation</h3>
              <p className="small"><strong className="num">{compact(a.chatModeration.blockedCount)}</strong> blocked since boot (counted here) · last {fmtTime(a.chatModeration.lastBlockedAt)}</p>
              {a.chatModeration.recent.length ? (
                <ul className="plain small rows">
                  {a.chatModeration.recent.slice(0, 8).map((b, i) => <li key={`${b.at}-${i}`}><span className="num muted">{fmtTime(b.at)}</span> {b.matchId} · {b.reason ?? 'blocked'} · <q className="truncate" title={b.text}>{b.text}</q></li>)}
                </ul>
              ) : <p className="muted small">Nothing blocked.</p>}
            </div>
            <div className="card tight stack-sm">
              <h3>Predictions per minute</h3>
              <List v={a.predictionsPerMinute} empty="No predictions in the last 15 minutes.">
                {(rows) => {
                  const max = Math.max(...rows.map((r) => r.n));
                  return (
                    <ul className="plain small rows">
                      {rows.map((r) => <li key={r.minute} className="minute-row"><span className="num muted">{fmtTime(r.minute).slice(0, 5)}</span><span className="bar" aria-hidden="true"><span style={{ width: `${pct(r.n, max)}%` }} /></span><strong className="num">{r.n}</strong></li>)}
                    </ul>
                  );
                }}
              </List>
            </div>
            <div className="card tight stack-sm">
              <h3>429 and 5xx responses</h3>
              {a.httpErrors.length ? (
                <ul className="plain small rows">
                  {a.httpErrors.slice(0, 15).map((e, i) => <li key={`${e.at}-${i}`} className="row-between"><span className="mono truncate" title={`${e.method} ${e.route}`}>{e.method} {e.route}</span><span className="nowrap"><Badge tone="warn" icon="!">{e.status}</Badge> <span className="num muted">{fmtTime(e.at)}</span></span></li>)}
                </ul>
              ) : <p className="muted small">None since boot.</p>}
            </div>
          </div>
        )}
      </State>
    </Section>
  );
}
