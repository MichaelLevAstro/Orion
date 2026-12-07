import { describe, expect, it } from 'vitest';
import type { NetworkEntry } from '../../types/networkLog';
import { groupByHost, matchesFilter } from './NetworkPanel';
import { mergeEntries } from './useNetworkLog';

const body = { text: '', bytes: 0, truncated: false };

const entry = (overrides: Partial<NetworkEntry>): NetworkEntry => ({
  origin: 'backend',
  id: 1,
  rev: 1,
  host: 'api.example.com',
  method: 'POST',
  url: 'https://api.example.com/v1/chat?stream=1',
  startedAtMs: 1000,
  durationMs: 10,
  state: 'complete',
  requestHeaders: [],
  requestBody: body,
  status: 200,
  responseHeaders: [],
  responseBody: body,
  error: null,
  ...overrides,
});

describe('mergeEntries', () => {
  it('replaces an entry with the same origin and id', () => {
    const first = mergeEntries(new Map(), [entry({ state: 'pending', status: null })]);
    const second = mergeEntries(first, [entry({ rev: 2 })]);
    expect(second.size).toBe(1);
    expect([...second.values()][0].state).toBe('complete');
  });

  it('keeps backend and app entries with equal ids apart', () => {
    const merged = mergeEntries(new Map(), [entry({}), entry({ origin: 'app' })]);
    expect(merged.size).toBe(2);
  });
});

describe('matchesFilter', () => {
  it('matches method, host and path case-insensitively', () => {
    expect(matchesFilter(entry({}), 'post')).toBe(true);
    expect(matchesFilter(entry({}), 'EXAMPLE')).toBe(true);
    expect(matchesFilter(entry({}), '/v1/chat')).toBe(true);
    expect(matchesFilter(entry({}), 'nope')).toBe(false);
  });

  it('treats a blank filter as match-all', () => {
    expect(matchesFilter(entry({}), '   ')).toBe(true);
  });
});

describe('groupByHost', () => {
  it('groups by host, newest host first, newest request first, counting failures', () => {
    const groups = groupByHost([
      entry({ id: 1, host: 'a.test', startedAtMs: 100 }),
      entry({ id: 2, host: 'b.test', startedAtMs: 300, status: 500 }),
      entry({ id: 3, host: 'a.test', startedAtMs: 200, state: 'failed', status: null }),
    ]);
    expect(groups.map((g) => g.host)).toEqual(['b.test', 'a.test']);
    expect(groups[1].entries.map((e) => e.id)).toEqual([3, 1]);
    expect(groups[0].failed).toBe(1);
    expect(groups[1].failed).toBe(1);
  });
});
