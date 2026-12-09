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

/** The quota-exhausted message, with the reset time in the user's local time zone. */
export function quotaMessage(resetsAt: Date, now = new Date()): string {
  const when = sameLocalDay(resetsAt, now) ? 'hoy' : 'mañana';
  return `Llegaste al límite diario de YouTube. Podés seguir ${when} desde las ${formatTime(resetsAt)}.`;
}
