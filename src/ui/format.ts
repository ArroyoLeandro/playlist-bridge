const dayFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
const numberFormat = new Intl.NumberFormat('es');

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
