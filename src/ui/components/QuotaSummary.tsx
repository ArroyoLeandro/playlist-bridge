import { useEffect, useState } from 'react';
import { formatCountdown, formatNumber, formatTime, resetDay } from '../format';
import { DayPlan } from './DayPlan';

interface Needs {
  searchesRequired: number;
  unitsRequired: number;
  tracksPerDay: number[];
}

/** Re-renders every half minute so the countdown keeps moving while the page stays open. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** What the copy costs against today's YouTube quota. While `needs` is null the figures show as skeletons. */
export function QuotaSummary({
  resetAt,
  needs,
  remaining,
}: {
  resetAt: Date;
  needs: Needs | null;
  remaining: { search: number; units: number };
}) {
  const now = useNow(30_000);
  const days = needs?.tracksPerDay.length ?? 0;
  return (
    <section className="quota" aria-labelledby="quota-title" aria-busy={needs === null}>
      <h3 id="quota-title">Cuota de YouTube</h3>
      <dl className="stats">
        <div className="stat stat-clock">
          <dt>Se renueva en</dt>
          <dd role="timer">{formatCountdown(resetAt.getTime() - now)}</dd>
          <dd className="stat-note">
            {resetDay(resetAt, new Date(now))} a las {formatTime(resetAt)}
          </dd>
        </div>
        <div className="stat">
          <dt>Búsquedas que necesita</dt>
          <dd>{needs ? formatNumber(needs.searchesRequired) : <span className="skeleton skeleton-figure" />}</dd>
          <dd className="stat-note">quedan {formatNumber(remaining.search)} hoy</dd>
        </div>
        <div className="stat">
          <dt>Unidades que necesita</dt>
          <dd>{needs ? formatNumber(needs.unitsRequired) : <span className="skeleton skeleton-figure" />}</dd>
          <dd className="stat-note">quedan {formatNumber(remaining.units)} hoy</dd>
        </div>
        <div className="stat">
          <dt>Días de copia</dt>
          <dd>{needs ? formatNumber(days) : <span className="skeleton skeleton-figure" />}</dd>
          <dd className="stat-note">
            {needs ? (days === 1 ? 'termina hoy' : 'retomás cada día') : <span className="skeleton skeleton-line" />}
          </dd>
        </div>
      </dl>
      {needs ? (
        <DayPlan tracksPerDay={needs.tracksPerDay} />
      ) : (
        <div className="day-plan" aria-hidden="true">
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-bar" />
          <span className="skeleton skeleton-short" />
          <span className="skeleton skeleton-short" />
        </div>
      )}
      <p className="hint quota-hint">
        YouTube da 100 búsquedas y 10.000 unidades por día; agregar un video cuesta 50. Todo se renueva a la medianoche
        del Pacífico. La cuenta es de este navegador: si usaste tu proyecto de Google desde otro lado, YouTube puede
        cortar antes.
      </p>
    </section>
  );
}
