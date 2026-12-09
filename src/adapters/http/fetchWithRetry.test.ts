import { describe, expect, it } from 'vitest';
import { fetchWithRetry } from './fetchWithRetry';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

function fakeFetch(responses: Response[]) {
  const calls: string[] = [];
  const fetchFn = async (input: RequestInfo | URL) => {
    calls.push(String(input));
    const next = responses.shift();
    if (!next) throw new Error('No more fake responses');
    return next;
  };
  return { fetchFn, calls };
}

function fakeSleep() {
  const waits: number[] = [];
  return { sleep: async (ms: number) => void waits.push(ms), waits };
}

describe('fetchWithRetry', () => {
  it('waits for Retry-After seconds on 429 and retries', async () => {
    const { fetchFn, calls } = fakeFetch([
      json(429, { error: { status: 429, message: 'Too many requests' } }, { 'Retry-After': '3' }),
      json(200, { ok: true }),
    ]);
    const { sleep, waits } = fakeSleep();
    const response = await fetchWithRetry({ fetchFn, sleep })('https://api.example/x');
    expect(response.status).toBe(200);
    expect(waits).toEqual([3000]);
    expect(calls).toHaveLength(2);
  });

  it('accepts Retry-After as an HTTP date', async () => {
    const { fetchFn } = fakeFetch([
      json(429, {}, { 'Retry-After': 'Wed, 09 Dec 2026 15:00:10 GMT' }),
      json(200, {}),
    ]);
    const { sleep, waits } = fakeSleep();
    const now = () => new Date('2026-12-09T15:00:00Z');
    await fetchWithRetry({ fetchFn, sleep, now })('https://api.example/x');
    expect(waits).toEqual([10_000]);
  });

  it('waits one second when the browser cannot read Retry-After', async () => {
    const { fetchFn } = fakeFetch([json(429, {}), json(200, {})]);
    const { sleep, waits } = fakeSleep();
    await fetchWithRetry({ fetchFn, sleep })('https://api.example/x');
    expect(waits).toEqual([1000]);
  });

  it('gives up after the retry limit and returns the last 429', async () => {
    const { fetchFn, calls } = fakeFetch([json(429, {}), json(429, {}), json(429, {})]);
    const { sleep, waits } = fakeSleep();
    const response = await fetchWithRetry({ fetchFn, sleep, maxRetries: 2 })('https://api.example/x');
    expect(response.status).toBe(429);
    expect(calls).toHaveLength(3);
    expect(waits).toHaveLength(2);
  });

  it('does not retry a Spotify quota 429 (reason QUOTA_EXCEEDED)', async () => {
    const { fetchFn, calls } = fakeFetch([
      json(
        429,
        { error: { status: 429, message: 'Too many requests', reason: 'QUOTA_EXCEEDED' } },
        { 'Retry-After': '86400' },
      ),
    ]);
    const { sleep, waits } = fakeSleep();
    const response = await fetchWithRetry({ fetchFn, sleep })('https://api.example/x');
    expect(response.status).toBe(429);
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('passes other responses through without waiting', async () => {
    const { fetchFn, calls } = fakeFetch([json(403, { error: {} })]);
    const { sleep, waits } = fakeSleep();
    const response = await fetchWithRetry({ fetchFn, sleep })('https://api.example/x');
    expect(response.status).toBe(403);
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });
});
