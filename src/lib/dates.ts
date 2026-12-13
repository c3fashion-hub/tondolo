// Dates are stored as YYYY-MM-DD (the wedding's own calendar day), so they're handled as UTC
// to avoid shifting a day in other time zones.
function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// "Mon 26 July 2027", with no comma after the day name. Built from two parts because newer
// versions of the browser's date library add one ("Mon, 26 July 2027") and older ones don't, so the
// same date would read differently from one phone or server to the next.
function withWeekday(iso: string, month: "long" | "short"): string {
  const date = parse(iso);
  const weekday = date.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  return `${weekday} ${date.toLocaleDateString("en-GB", { day: "numeric", month, year: "numeric", timeZone: "UTC" })}`;
}

export const formatLongDate = (iso: string): string => withWeekday(iso, "long");

export const formatShortDate = (iso: string): string => withWeekday(iso, "short");

// Whole days from `today` to `iso`, both YYYY-MM-DD.
export function daysBetween(today: string, iso: string): number {
  return Math.round((parse(iso).getTime() - parse(today).getTime()) / 86_400_000);
}

export function todayIn(timeZone = "Europe/London", now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
