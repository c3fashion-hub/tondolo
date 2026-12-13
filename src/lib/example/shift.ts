import { TODAY } from "./wedding.ts";

// The example wedding is written as of TODAY (Sunday 18 October 2026). Shown to visitors, it moves
// forward with the calendar so it never looks out of date: every date in it is shifted by the same
// number of whole weeks, which keeps the wedding on a Saturday and "due on Friday" true.
const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const DATE = /^(\d{4}-\d{2}-\d{2})(T[\d:.]+Z?)?$/;

// Whole weeks from the example's own date to the latest that isn't after `realToday`; never backwards.
export function exampleShift(realToday: string): number {
  const days = Math.round((ms(realToday) - ms(TODAY)) / DAY);
  return days > 0 ? Math.floor(days / 7) * 7 : 0;
}

// The shift already applied, worked out from the `today` a screen was given (0 in the fixed preview).
export const shiftFor = (today: string) => Math.round((ms(today) - ms(TODAY)) / DAY);

// A copy of plain data with every YYYY-MM-DD date (and date-time) moved `days` days.
export function shiftDates<T>(value: T, days: number): T {
  if (!days) return value;
  if (typeof value === "string") {
    const m = DATE.exec(value);
    return (m ? new Date(ms(m[1]) + days * DAY).toISOString().slice(0, 10) + (m[2] ?? "") : value) as T;
  }
  if (Array.isArray(value)) return value.map((v) => shiftDates(v, days)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftDates(v, days)])) as T;
  }
  return value;
}
