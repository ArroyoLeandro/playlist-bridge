import { describe, expect, it } from 'vitest';
import { estimateTransfer } from './estimate';

describe('estimateTransfer', () => {
  it('plans a 320-track playlist over 4 days with a full quota (search allows 100 per day)', () => {
    const plan = estimateTransfer(320, { search: 100, units: 10_000 });
    expect(plan.searchesRequired).toBe(320);
    expect(plan.unitsRequired).toBe(50 + 320 * 50);
    expect(plan.tracksPerDay).toEqual([100, 100, 100, 20]);
  });

  it('starts with what is left today on this device', () => {
    const plan = estimateTransfer(320, { search: 30, units: 10_000 });
    expect(plan.tracksPerDay).toEqual([30, 100, 100, 90]);
  });

  it('counts the units bucket when it is the tighter limit today', () => {
    // 1,050 units: 50 for the new playlist, then 20 inserts.
    const plan = estimateTransfer(150, { search: 100, units: 1_050 });
    expect(plan.tracksPerDay).toEqual([20, 100, 30]);
  });

  it('skips the playlist cost and the searches already cached when resuming', () => {
    const plan = estimateTransfer(10, { search: 100, units: 500 }, { playlistExists: true, cachedSearches: 4 });
    expect(plan.searchesRequired).toBe(6);
    expect(plan.unitsRequired).toBe(500);
    expect(plan.tracksPerDay).toEqual([10]);
  });

  it('needs no days for an empty playlist', () => {
    expect(estimateTransfer(0, { search: 100, units: 10_000 }).tracksPerDay).toEqual([]);
  });
});
