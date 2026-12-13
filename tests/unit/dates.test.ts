import { test } from "node:test";
import assert from "node:assert/strict";
import { formatLongDate, formatShortDate } from "../../src/lib/dates.ts";

test("dates read the same on every phone and server, with no comma after the day", () => {
  assert.equal(formatLongDate("2027-07-26"), "Mon 26 July 2027");
  assert.equal(formatShortDate("2027-06-26"), "Sat 26 Jun 2027");
  assert.equal(formatShortDate("2026-12-01"), "Tue 1 Dec 2026");
});
