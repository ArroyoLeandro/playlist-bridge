import { DAILY_LIMITS, OPERATION_COST, type QuotaBucket } from './quota';

export interface TransferPlan {
  searchesRequired: number;
  unitsRequired: number;
  /** Tracks that fit each day, starting today. Its length is the number of days. */
  tracksPerDay: number[];
}

const INSERT_UNITS = OPERATION_COST.insertItem.amount;
const PLAYLIST_UNITS = OPERATION_COST.createPlaylist.amount;

/**
 * Estimates the quota a transfer needs and how many tracks fit each day.
 * Each track costs one search (its own bucket) and one insert (units bucket).
 */
export function estimateTransfer(
  trackCount: number,
  remainingToday: Record<QuotaBucket, number>,
  options: { playlistExists?: boolean; cachedSearches?: number } = {},
): TransferPlan {
  const cached = Math.min(options.cachedSearches ?? 0, trackCount);
  const playlistUnits = options.playlistExists ? 0 : PLAYLIST_UNITS;
  const plan: TransferPlan = {
    searchesRequired: trackCount - cached,
    unitsRequired: playlistUnits + trackCount * INSERT_UNITS,
    tracksPerDay: [],
  };

  let left = trackCount;
  let cachedLeft = cached;
  let budget = { ...remainingToday, units: remainingToday.units - playlistUnits };
  while (left > 0) {
    const inserts = Math.max(0, Math.floor(budget.units / INSERT_UNITS));
    const fits = Math.min(left, inserts, cachedLeft + Math.max(0, budget.search));
    plan.tracksPerDay.push(fits);
    cachedLeft -= Math.min(cachedLeft, fits);
    left -= fits;
    budget = { ...DAILY_LIMITS };
    // A full day always fits at least one track, so the loop ends.
  }
  return plan;
}
