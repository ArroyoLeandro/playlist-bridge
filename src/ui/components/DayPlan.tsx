import { formatNumber } from '../format';

/** How the copy spreads over the days the quota allows. */
export function DayPlan({ tracksPerDay }: { tracksPerDay: number[] }) {
  const total = tracksPerDay.reduce((sum, n) => sum + n, 0);
  if (total === 0) return null;
  const days = tracksPerDay.length;
  return (
    <figure className="day-plan">
      <figcaption>
        {days === 1
          ? 'Todo entra en la cuota de hoy.'
          : `La copia lleva ${days} días: YouTube permite unas 100 búsquedas por día.`}
      </figcaption>
      <ol>
        {tracksPerDay.map((count, index) => (
          <li key={index} style={{ flexGrow: Math.max(count, total / 40) }}>
            <span className="day-bar" />
            <span className="day-label">{index === 0 ? 'Hoy' : index === 1 ? 'Mañana' : `Día ${index + 1}`}</span>
            <span className="day-count">{formatNumber(count)}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
