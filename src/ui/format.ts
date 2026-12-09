const dayFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
// Spanish skips the separator below 10.000 by default; 'always' keeps 9.600 next to 10.000 consistent.
const numberFormat = new Intl.NumberFormat('es', { useGrouping: 'always' });

export const formatNumber = (value: number) => numberFormat.format(value);
/** Built per call so it follows the current time zone. */
export const formatTime = (date: Date) =>
  new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
export const formatDay = (date: Date) => dayFormat.format(date);

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "hoy" or "mañana", seen from the user's local day. */
export const resetDay = (resetsAt: Date, now = new Date()) => (sameLocalDay(resetsAt, now) ? 'hoy' : 'mañana');

/** Time left until the quota resets, rounded up to the minute. */
export function formatCountdown(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes <= 0) return 'menos de 1 min';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** The quota-exhausted message, with the reset time in the user's local time zone. */
export function quotaMessage(resetsAt: Date, now = new Date()): string {
  const when = resetDay(resetsAt, now);
  return `Llegaste al límite diario de YouTube. Podés seguir ${when} desde las ${formatTime(resetsAt)}.`;
}

/** How much of the copy fits in today's quota, in one line next to the start button. */
export function todayNote(tracksPerDay: number[]): string {
  const total = tracksPerDay.reduce((sum, n) => sum + n, 0);
  const today = tracksPerDay[0] ?? 0;
  const later = tracksPerDay.length - 1;
  if (today === 0) return 'Hoy no queda cuota: la copia avanza cuando se renueve.';
  if (later === 0) return `Hoy se pasan las ${formatNumber(total)} canciones.`;
  const rest = later === 1 ? 'el resto, mañana' : `el resto, en los próximos ${later} días`;
  return `Hoy se pasan ${formatNumber(today)} de ${formatNumber(total)} canciones; ${rest}.`;
}
