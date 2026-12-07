import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Pause, Play, Trash2, X } from 'lucide-react';
import { defineMessages, useIntl } from '../../i18n';
import { Button } from '../ui/button';
import { cn } from '../../utils';
import type { NetworkBody, NetworkEntry } from '../../types/networkLog';
import { entryKey, useNetworkLog } from './useNetworkLog';

const i18n = defineMessages({
  title: { id: 'networkPanel.title', defaultMessage: 'Network' },
  close: { id: 'networkPanel.close', defaultMessage: 'Hide network panel' },
  pause: { id: 'networkPanel.pause', defaultMessage: 'Pause updates' },
  resume: { id: 'networkPanel.resume', defaultMessage: 'Resume updates' },
  clear: { id: 'networkPanel.clear', defaultMessage: 'Clear log' },
  showLocal: { id: 'networkPanel.showLocal', defaultMessage: 'Show local traffic' },
  filterPlaceholder: {
    id: 'networkPanel.filterPlaceholder',
    defaultMessage: 'Filter by host, path or method',
  },
  empty: { id: 'networkPanel.empty', defaultMessage: 'No network calls yet.' },
  backendUnavailable: {
    id: 'networkPanel.backendUnavailable',
    defaultMessage: 'Backend log unavailable: {error}',
  },
  summary: {
    id: 'networkPanel.summary',
    defaultMessage: '{calls, plural, one {# call} other {# calls}} · {failed} failed',
  },
  request: { id: 'networkPanel.request', defaultMessage: 'Request' },
  response: { id: 'networkPanel.response', defaultMessage: 'Response' },
  headers: { id: 'networkPanel.headers', defaultMessage: 'Headers' },
  body: { id: 'networkPanel.body', defaultMessage: 'Body' },
  noBody: { id: 'networkPanel.noBody', defaultMessage: 'No body' },
  bodyUnavailable: {
    id: 'networkPanel.bodyUnavailable',
    defaultMessage: 'Response bodies are not visible for app-level requests.',
  },
  truncated: {
    id: 'networkPanel.truncated',
    defaultMessage: 'Showing the first part of {bytes} total.',
  },
  waiting: { id: 'networkPanel.waiting', defaultMessage: 'Waiting for response…' },
  streaming: { id: 'networkPanel.streaming', defaultMessage: 'Streaming…' },
  failed: { id: 'networkPanel.failed', defaultMessage: 'Failed' },
  backendBadge: { id: 'networkPanel.backendBadge', defaultMessage: 'backend' },
  appBadge: { id: 'networkPanel.appBadge', defaultMessage: 'app' },
});

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/;

export const isLocalHost = (host: string) => LOCAL_HOST.test(host);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(ms: number | null): string {
  if (ms === null) return '…';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function prettyBody(body: NetworkBody): string {
  if (body.truncated) return body.text;
  try {
    return JSON.stringify(JSON.parse(body.text), null, 2);
  } catch {
    return body.text;
  }
}

function pathOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

function statusClass(entry: NetworkEntry): string {
  if (entry.state === 'failed' || (entry.status !== null && entry.status >= 400)) {
    return 'bg-red-500/15 text-red-600 dark:text-red-400';
  }
  if (entry.state === 'complete') return 'bg-green-500/15 text-green-700 dark:text-green-400';
  return 'bg-background-tertiary text-text-muted';
}

export function matchesFilter(entry: NetworkEntry, filter: string): boolean {
  const needle = filter.trim().toLowerCase();
  if (!needle) return true;
  return `${entry.method} ${entry.host} ${pathOf(entry.url)}`.toLowerCase().includes(needle);
}

export interface HostGroup {
  host: string;
  entries: NetworkEntry[];
  failed: number;
  lastStartedAtMs: number;
}

export function groupByHost(entries: NetworkEntry[]): HostGroup[] {
  const groups = new Map<string, HostGroup>();
  for (const entry of entries) {
    const group = groups.get(entry.host) ?? {
      host: entry.host,
      entries: [],
      failed: 0,
      lastStartedAtMs: 0,
    };
    group.entries.push(entry);
    if (entry.state === 'failed' || (entry.status !== null && entry.status >= 400)) {
      group.failed++;
    }
    group.lastStartedAtMs = Math.max(group.lastStartedAtMs, entry.startedAtMs);
    groups.set(entry.host, group);
  }
  for (const group of groups.values()) {
    group.entries.sort((a, b) => b.startedAtMs - a.startedAtMs);
  }
  return [...groups.values()].sort((a, b) => b.lastStartedAtMs - a.lastStartedAtMs);
}

function HeaderTable({ headers }: { headers: [string, string][] }) {
  if (headers.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-[11px]">
      {headers.map(([name, value], index) => (
        <div key={`${name}-${index}`} className="contents">
          <dt className="text-text-muted">{name}</dt>
          <dd className="break-all text-text-primary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BodyBlock({ body, emptyText }: { body: NetworkBody; emptyText: string }) {
  const intl = useIntl();
  if (body.bytes === 0) return <p className="text-[11px] text-text-muted">{emptyText}</p>;
  return (
    <div className="flex flex-col gap-1">
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-background-secondary p-2 font-mono text-[11px] text-text-primary">
        {prettyBody(body)}
      </pre>
      {body.truncated && (
        <p className="text-[11px] text-text-muted">
          {intl.formatMessage(i18n.truncated, { bytes: formatBytes(body.bytes) })}
        </p>
      )}
    </div>
  );
}

function EntryDetail({ entry }: { entry: NetworkEntry }) {
  const intl = useIntl();
  const responseEmpty =
    entry.origin === 'app'
      ? intl.formatMessage(i18n.bodyUnavailable)
      : entry.state === 'pending'
        ? intl.formatMessage(i18n.waiting)
        : intl.formatMessage(i18n.noBody);

  return (
    <div className="flex flex-col gap-3 border-t border-border-primary bg-background-primary px-3 py-2">
      <section className="flex flex-col gap-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
          {intl.formatMessage(i18n.request)}
        </h4>
        <p className="break-all font-mono text-[11px] text-text-primary">
          {entry.method} {entry.url}
        </p>
        <HeaderTable headers={entry.requestHeaders} />
        <BodyBlock body={entry.requestBody} emptyText={intl.formatMessage(i18n.noBody)} />
      </section>
      <section className="flex flex-col gap-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
          {intl.formatMessage(i18n.response)}
          {entry.status !== null && <span className="ml-2 font-mono">{entry.status}</span>}
          {entry.state === 'streaming' && (
            <span className="ml-2 normal-case">{intl.formatMessage(i18n.streaming)}</span>
          )}
        </h4>
        {entry.error && (
          <p className="break-all font-mono text-[11px] text-red-600 dark:text-red-400">
            {entry.error}
          </p>
        )}
        <HeaderTable headers={entry.responseHeaders} />
        <BodyBlock body={entry.responseBody} emptyText={responseEmpty} />
      </section>
    </div>
  );
}

function EntryRow({ entry }: { entry: NetworkEntry }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const status =
    entry.status !== null
      ? String(entry.status)
      : entry.state === 'failed'
        ? intl.formatMessage(i18n.failed)
        : '…';

  return (
    <li className="border-t border-border-primary first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-background-secondary"
      >
        {open ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}
        <span className={cn('rounded px-1.5 py-0.5 font-mono text-[10px]', statusClass(entry))}>
          {status}
        </span>
        <span className="font-mono text-[11px] font-semibold">{entry.method}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={entry.url}>
          {pathOf(entry.url)}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-text-muted">
          {formatDuration(entry.durationMs)}
        </span>
        <span className="shrink-0 rounded bg-background-tertiary px-1 text-[9px] uppercase text-text-muted">
          {intl.formatMessage(entry.origin === 'backend' ? i18n.backendBadge : i18n.appBadge)}
        </span>
      </button>
      {open && <EntryDetail entry={entry} />}
    </li>
  );
}

function HostSection({ group }: { group: HostGroup }) {
  const intl = useIntl();
  const [open, setOpen] = useState(true);

  return (
    <section className="rounded-lg border border-border-primary">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        <span className="min-w-0 flex-1 truncate text-xs font-medium">{group.host}</span>
        <span className="shrink-0 text-[10px] text-text-muted">
          {intl.formatMessage(i18n.summary, {
            calls: group.entries.length,
            failed: group.failed,
          })}
        </span>
      </button>
      {open && (
        <ul className="border-t border-border-primary">
          {group.entries.map((entry) => (
            <EntryRow key={entryKey(entry)} entry={entry} />
          ))}
        </ul>
      )}
    </section>
  );
}

interface NetworkPanelProps {
  onClose: () => void;
}

export function NetworkPanel({ onClose }: NetworkPanelProps) {
  const intl = useIntl();
  const [paused, setPaused] = useState(false);
  const [showLocal, setShowLocal] = useState(false);
  const [filter, setFilter] = useState('');
  const { entries, backendError, clear } = useNetworkLog(true, paused);

  const groups = useMemo(
    () =>
      groupByHost(
        [...entries.values()].filter(
          (entry) => (showLocal || !isLocalHost(entry.host)) && matchesFilter(entry, filter)
        )
      ),
    [entries, showLocal, filter]
  );

  const pauseLabel = intl.formatMessage(paused ? i18n.resume : i18n.pause);

  return (
    <aside
      aria-label={intl.formatMessage(i18n.title)}
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-border-primary bg-background-primary"
    >
      <header className="flex items-center gap-1 border-b border-border-primary px-3 py-2">
        <h2 className="flex-1 text-sm font-medium">{intl.formatMessage(i18n.title)}</h2>
        <Button
          variant="ghost"
          size="xs"
          title={pauseLabel}
          aria-label={pauseLabel}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          title={intl.formatMessage(i18n.clear)}
          aria-label={intl.formatMessage(i18n.clear)}
          onClick={() => void clear()}
        >
          <Trash2 className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="xs"
          title={intl.formatMessage(i18n.close)}
          aria-label={intl.formatMessage(i18n.close)}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex flex-col gap-2 border-b border-border-primary px-3 py-2">
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={intl.formatMessage(i18n.filterPlaceholder)}
          aria-label={intl.formatMessage(i18n.filterPlaceholder)}
          className="w-full rounded-md border border-border-primary bg-background-primary px-2 py-1 text-xs"
        />
        <label className="flex items-center gap-2 text-[11px] text-text-muted">
          <input
            type="checkbox"
            checked={showLocal}
            onChange={(event) => setShowLocal(event.target.checked)}
          />
          {intl.formatMessage(i18n.showLocal)}
        </label>
        {backendError && (
          <p className="break-all text-[11px] text-red-600 dark:text-red-400">
            {intl.formatMessage(i18n.backendUnavailable, { error: backendError })}
          </p>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {groups.length === 0 ? (
          <p className="text-xs text-text-muted">{intl.formatMessage(i18n.empty)}</p>
        ) : (
          groups.map((group) => <HostSection key={group.host} group={group} />)
        )}
      </div>
    </aside>
  );
}
