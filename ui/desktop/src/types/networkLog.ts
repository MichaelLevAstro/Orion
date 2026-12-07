export interface NetworkBody {
  text: string;
  bytes: number;
  truncated: boolean;
}

export type NetworkState = 'pending' | 'streaming' | 'complete' | 'failed';

export type NetworkOrigin = 'backend' | 'app';

export interface NetworkEntry {
  origin: NetworkOrigin;
  id: number;
  rev: number;
  host: string;
  method: string;
  url: string;
  startedAtMs: number;
  durationMs: number | null;
  state: NetworkState;
  requestHeaders: [string, string][];
  requestBody: NetworkBody;
  status: number | null;
  responseHeaders: [string, string][];
  responseBody: NetworkBody;
  error: string | null;
}

export interface NetworkLogSnapshot {
  entries: NetworkEntry[];
  latestRev: number;
}
