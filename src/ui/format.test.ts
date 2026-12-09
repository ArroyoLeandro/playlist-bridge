import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatCountdown, quotaMessage } from './format';

describe('quotaMessage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows the Pacific-midnight reset in the user local time', () => {
    vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires');
    // 08:00 UTC = 05:00 in Buenos Aires, the next local day.
    const message = quotaMessage(new Date('2026-12-10T08:00:00Z'), new Date('2026-12-09T22:00:00Z'));
    expect(message).toBe('Llegaste al límite diario de YouTube. Podés seguir mañana desde las 05:00.');
  });

  it('says "hoy" when the reset falls later the same local day', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    // 08:00 UTC = 17:00 in Tokyo; it is 10:00 there now.
    const message = quotaMessage(new Date('2026-12-10T08:00:00Z'), new Date('2026-12-10T01:00:00Z'));
    expect(message).toBe('Llegaste al límite diario de YouTube. Podés seguir hoy desde las 17:00.');
  });
});

describe('formatCountdown', () => {
  const MIN = 60_000;
  it('shows hours and minutes left until the quota resets', () => {
    expect(formatCountdown(5 * 60 * MIN + 12 * MIN)).toBe('5 h 12 min');
    expect(formatCountdown(3 * 60 * MIN)).toBe('3 h');
    expect(formatCountdown(45 * MIN)).toBe('45 min');
  });

  it('rounds partial minutes up, so it never claims zero time left too early', () => {
    expect(formatCountdown(5 * 60 * MIN + 11 * MIN + 30_000)).toBe('5 h 12 min');
    expect(formatCountdown(20_000)).toBe('1 min');
    expect(formatCountdown(0)).toBe('menos de 1 min');
  });
});
