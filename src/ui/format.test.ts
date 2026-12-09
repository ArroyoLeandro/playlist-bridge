import { afterEach, describe, expect, it, vi } from 'vitest';
import { quotaMessage } from './format';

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
