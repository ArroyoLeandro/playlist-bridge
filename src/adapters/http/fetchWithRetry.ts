export type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface RetryOptions {
  fetchFn?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  maxRetries?: number;
  /** Used when Retry-After is missing or not exposed to the browser by CORS. */
  defaultDelayMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Wraps fetch so a 429 waits for Retry-After and tries again.
 * A 429 that reports a spent quota (Spotify reason QUOTA_EXCEEDED) is returned at once:
 * waiting would take hours, so the caller decides what to tell the user.
 */
export function fetchWithRetry(options: RetryOptions = {}): FetchFn {
  const {
    fetchFn = (input, init) => fetch(input, init),
    sleep = defaultSleep,
    now = () => new Date(),
    maxRetries = 5,
    defaultDelayMs = 1000,
  } = options;

  return async (input, init) => {
    let attempt = 0;
    for (;;) {
      const response = await fetchFn(input, init);
      if (response.status !== 429 || attempt >= maxRetries) return response;
      if (await isQuotaExhausted(response)) return response;
      attempt += 1;
      await sleep(retryDelayMs(response.headers.get('Retry-After'), now(), defaultDelayMs));
    }
  };
}

async function isQuotaExhausted(response: Response): Promise<boolean> {
  try {
    const body = (await response.clone().json()) as { error?: { reason?: string } };
    return body.error?.reason === 'QUOTA_EXCEEDED';
  } catch {
    return false;
  }
}

function retryDelayMs(header: string | null, now: Date, fallbackMs: number): number {
  if (!header) return fallbackMs;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - now.getTime());
  return fallbackMs;
}
