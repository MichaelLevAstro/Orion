import type { Session, WebRequestFilter } from 'electron';
import type { NetworkBody, NetworkEntry, NetworkLogSnapshot } from '../types/networkLog';

const MAX_ENTRIES = 1000;
const MAX_BODY_BYTES = 256 * 1024;
const FILTER: WebRequestFilter = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'x-goog-api-key',
]);
const SENSITIVE_QUERY_KEYS = new Set(['key', 'api_key', 'apikey', 'token', 'access_token']);

let nextId = 1;
let rev = 0;
const entries = new Map<string, NetworkEntry>();

function emptyBody(): NetworkBody {
  return { text: '', bytes: 0, truncated: false };
}

function redactUrl(raw: string): string {
  try {
    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        url.searchParams.set(key, '[redacted]');
      }
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function headerList(headers: Record<string, string | string[]> | undefined): [string, string][] {
  return Object.entries(headers ?? {}).map(([name, value]) => {
    const joined = Array.isArray(value) ? value.join(', ') : value;
    return [
      name,
      SENSITIVE_HEADERS.has(name.toLowerCase()) ? `${joined.slice(0, 8)}…[redacted]` : joined,
    ];
  });
}

function uploadBody(uploadData: { bytes?: Buffer; file?: string }[] | undefined): NetworkBody {
  const chunks = (uploadData ?? []).map((part) =>
    part.bytes ? part.bytes : Buffer.from(part.file ? `[file ${part.file}]` : '')
  );
  const all = Buffer.concat(chunks);
  return {
    text: all.subarray(0, MAX_BODY_BYTES).toString('utf8'),
    bytes: all.length,
    truncated: all.length > MAX_BODY_BYTES,
  };
}

function touch(entry: NetworkEntry) {
  entry.rev = ++rev;
  entry.durationMs =
    entry.state === 'complete' || entry.state === 'failed'
      ? Date.now() - entry.startedAtMs
      : entry.durationMs;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/**
 * Records every http(s)/ws(s) request made through the session. Electron does
 * not expose response bodies at this layer, so only headers and status are kept.
 */
export function attachNetworkLog(target: Session) {
  const keys = new Map<number, string>();

  target.webRequest.onBeforeRequest(FILTER, (details, callback) => {
    const id = nextId++;
    const key = `app:${id}`;
    keys.set(details.id, key);
    const entry: NetworkEntry = {
      origin: 'app',
      id,
      rev: 0,
      host: hostOf(details.url),
      method: details.method,
      url: redactUrl(details.url),
      startedAtMs: Date.now(),
      durationMs: null,
      state: 'pending',
      requestHeaders: [],
      requestBody: uploadBody(details.uploadData),
      status: null,
      responseHeaders: [],
      responseBody: emptyBody(),
      error: null,
    };
    touch(entry);
    entries.set(key, entry);
    if (entries.size > MAX_ENTRIES) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    callback({});
  });

  target.webRequest.onSendHeaders(FILTER, (details) => {
    const entry = entries.get(keys.get(details.id) ?? '');
    if (!entry) return;
    entry.requestHeaders = headerList(details.requestHeaders);
    touch(entry);
  });

  target.webRequest.onCompleted(FILTER, (details) => {
    const key = keys.get(details.id);
    const entry = entries.get(key ?? '');
    keys.delete(details.id);
    if (!entry) return;
    entry.status = details.statusCode;
    entry.responseHeaders = headerList(details.responseHeaders);
    entry.state = 'complete';
    touch(entry);
  });

  target.webRequest.onErrorOccurred(FILTER, (details) => {
    const key = keys.get(details.id);
    const entry = entries.get(key ?? '');
    keys.delete(details.id);
    if (!entry) return;
    entry.error = details.error;
    entry.state = 'failed';
    touch(entry);
  });
}

export function readNetworkLog(sinceRev: number): NetworkLogSnapshot {
  return {
    entries: [...entries.values()].filter((entry) => entry.rev > sinceRev),
    latestRev: rev,
  };
}

export function clearNetworkLog() {
  entries.clear();
  rev++;
}
