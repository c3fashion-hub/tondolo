import { test } from "node:test";
import assert from "node:assert/strict";
import { emailDays, upcomingReminders } from "../../src/lib/reminder-list.ts";
import { PAYMENTS } from "../../src/lib/example/wedding.ts";
import type { Payment } from "../../src/lib/payments.ts";

const plain = (s: string) => s.replace(/[  ]/g, " ");

test("reminder emails go out 14 and 3 days before, from today on", () => {
  // The tester's earliest payment: due 18 December, added on 1 December (17 days ahead).
  assert.deepEqual(emailDays("2026-12-18", "2026-12-01"), ["2026-12-04", "2026-12-15"]);
  // Added inside the 14 days: the first email goes today.
  assert.deepEqual(emailDays("2026-12-10", "2026-12-01"), ["2026-12-01", "2026-12-07"]);
  assert.deepEqual(emailDays("2026-12-03", "2026-12-01"), []); // too close for the 3-day email too
  assert.deepEqual(emailDays("2026-11-20", "2026-12-01"), []);
});

test("the six invoices from the user test show in the app, soonest first, with their email days", () => {
  const due = (id: string, title: string, minor: number, on: string): Payment => ({ ...PAYMENTS[4], id, title, amount_minor: minor, currency: "GBP", due_on: on, supplier_id: null, paying_member_id: null });
  const payments = [
    due("1", "Midnight Groove – balance", 175000, "2027-05-01"), due("2", "Ivory Lane Bridal – balance", 70000, "2026-12-18"),
    due("3", "Crown & Curl – hair", 50000, "2027-01-15"), { ...due("4", "Paid already", 1000, "2026-12-05"), status: "paid" as const },
  ];
  const list = upcomingReminders({ payments, reminders: [{ id: "r", text: "Send the playlist to Midnight Groove", due_on: "2026-12-10", done: false }],
    today: "2026-12-01", emails: true, supplierName: () => null });
  assert.deepEqual(list.map((x) => x.title), ["Send the playlist to Midnight Groove", "Ivory Lane Bridal – balance", "Crown & Curl – hair", "Midnight Groove – balance"]);
  assert.equal(plain(list[1].amount!), "£700");
  assert.equal(list[1].detail, "Due Fri 18 Dec. We'll email you on Fri 4 Dec and Tue 15 Dec.");
  assert.equal(list[0].detail, "Your reminder, Thu 10 Dec.");
  const off = upcomingReminders({ payments, reminders: [], today: "2026-12-01", emails: false, supplierName: () => null });
  assert.equal(off[0].detail, "Due Fri 18 Dec. Email reminders are off.");
  assert.equal(upcomingReminders({ payments, reminders: [], today: "2026-12-01", emails: true, supplierName: () => null, limit: 2 }).length, 2);
  const late = upcomingReminders({ payments: [due("5", "Glow by Amara – make-up", 40000, "2026-12-10")], reminders: [], today: "2026-12-01", emails: true, supplierName: () => null });
  assert.equal(late[0].detail, "Due Thu 10 Dec. We'll email you within a day, and on Mon 7 Dec.");
});
