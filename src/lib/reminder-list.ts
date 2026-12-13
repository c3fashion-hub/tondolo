import { formatMinor } from "./money.ts";
import { daysBetween } from "./dates.ts";
import type { Payment } from "./payments.ts";

// The reminders coming up, in the app as well as by email (user test, 1 December 2026: "show
// upcoming reminders in the app"). For each payment still to pay, the days we'll email: 14 and 3
// days before it's due, as send-reminders does. Plus the reminders the couple set from their notes.
// Worked out from the wedding's own data; nothing here sends anything.

export const EMAIL_DAYS = [14, 3] as const;

export type Upcoming = { key: string; on: string; title: string; amount: string | null; detail: string; kind: "payment" | "yours" };

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// The days a reminder email goes out for a payment due on `due`, from today on. The 14-day email
// goes out on the first daily run inside the 14 days, so a payment added late still gets it today.
export function emailDays(due: string, today: string): string[] {
  const d = daysBetween(today, due);
  if (d < 0) return [];
  const days = EMAIL_DAYS.map((n) => addDays(due, -n)).filter((x) => x >= today);
  if (d <= 14 && d > 3 && !days.includes(addDays(due, -14))) days.unshift(today);
  return days;
}

export function upcomingReminders(input: {
  payments: Payment[]; reminders: { id: string; text: string; due_on: string; done: boolean }[]; today: string;
  emails: boolean; supplierName: (id: string | null) => string | null; limit?: number;
}): Upcoming[] {
  const { today } = input;
  const items: Upcoming[] = [];
  for (const p of input.payments) {
    if (p.is_estimate || p.status !== "due" || !p.due_on || p.due_on < today) continue;
    const days = emailDays(p.due_on, today);
    const left = daysBetween(today, p.due_on);
    const due = left === 0 ? "Due today" : left === 1 ? "Due tomorrow" : `Due ${short(p.due_on)}`;
    // The daily run is early in the morning, so an email "today" may already have gone, or go tomorrow.
    const soon = days.includes(today);
    const dated = days.filter((x) => x !== today).map(short);
    const emailWords = soon ? `We'll email you within a day${dated.length ? `, and on ${list(dated)}` : ""}.`
      : dated.length ? `We'll email you on ${list(dated)}.` : "Too close for an email reminder.";
    const supplier = input.supplierName(p.supplier_id);
    items.push({
      key: `p-${p.id}`, on: p.due_on, kind: "payment",
      title: supplier && !p.title.startsWith(supplier) ? `${p.title} (${supplier})` : p.title,
      amount: formatMinor(p.amount_minor, p.currency),
      detail: `${due}. ${input.emails ? emailWords : "Email reminders are off."}`,
    });
  }
  for (const r of input.reminders) {
    if (r.done || r.due_on < today) continue;
    items.push({ key: `r-${r.id}`, on: r.due_on, kind: "yours", title: r.text, amount: null, detail: `Your reminder, ${r.due_on === today ? "today" : short(r.due_on)}.` });
  }
  return items.sort((a, b) => a.on.localeCompare(b.on) || (a.kind === b.kind ? 0 : a.kind === "yours" ? -1 : 1)).slice(0, input.limit ?? 5);
}
