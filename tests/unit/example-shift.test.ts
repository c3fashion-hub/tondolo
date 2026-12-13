import { test } from "node:test";
import assert from "node:assert/strict";
import { exampleShift, shiftDates, shiftFor } from "../../src/lib/example/shift.ts";
import { PAYMENTS, REMINDERS, TODAY, WEDDING_DATE } from "../../src/lib/example/wedding.ts";
import { QUINTA_INVOICE } from "../../src/lib/example/scans.ts";

const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

test("the example moves forward in whole weeks, never back", () => {
  assert.equal(exampleShift(TODAY), 0);
  assert.equal(exampleShift("2026-10-01"), 0);
  assert.equal(exampleShift("2026-10-24"), 0);
  assert.equal(exampleShift("2026-10-25"), 7);
  assert.equal(exampleShift("2026-12-13"), 56);
});

test("every date moves by the same amount and keeps its weekday", () => {
  const days = exampleShift("2026-12-13");
  const s = shiftDates({ TODAY, WEDDING_DATE, PAYMENTS, REMINDERS }, days);
  assert.equal(s.TODAY, "2026-12-13");
  assert.equal(s.WEDDING_DATE, "2027-08-21");
  assert.equal(weekday(s.WEDDING_DATE), 6); // still a Saturday
  assert.equal(s.REMINDERS[0].due_on, "2026-12-16");
  assert.equal(s.PAYMENTS[0].paid_on, "2026-06-27");
  assert.equal(s.PAYMENTS[0].title, PAYMENTS[0].title);
  assert.equal(s.PAYMENTS[0].amount_minor, PAYMENTS[0].amount_minor);
  assert.equal(shiftFor(s.TODAY), days);
});

test("shifting leaves times, numbers and the original data alone", () => {
  assert.equal(shiftDates("2026-06-10T10:00:00Z", 7), "2026-06-17T10:00:00Z");
  assert.equal(shiftDates("13:00", 7), "13:00");
  assert.equal(shiftDates("FT 2026/118", 7), "FT 2026/118");
  assert.equal(shiftDates(null, 7), null);
  const moved = shiftDates(QUINTA_INVOICE, 56);
  assert.equal(moved.billed_to.event_date, "2027-08-21");
  assert.equal(QUINTA_INVOICE.billed_to.event_date, WEDDING_DATE);
  assert.equal(shiftDates(PAYMENTS, 0), PAYMENTS);
});
