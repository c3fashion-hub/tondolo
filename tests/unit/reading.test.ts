import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES } from "../../src/lib/categories.ts";
import { CATEGORY_NAMES, CONTRACT_SCHEMA, SCAN_SCHEMA, cleanContract, cleanScan, type ScanResult } from "../../supabase/functions/_shared/reading.ts";
import { amountToMinor, contractRow, draftsFrom, minorToText, missingTax, readError, taxFields, weddingMismatch, type WeddingFacts } from "../../src/lib/reading.ts";

// What the AI should return for the Quinta's invoice in the example wedding (spec: "Scan review").
const quinta: ScanResult = {
  readable: true, problem: null, document_kind: "invoice", language: "Portuguese",
  supplier: { name: "Quinta do Rio", legal_name: "Quinta do Rio, Lda.", tax_number: "PT500000000", email: null, phone: null, country: "Portugal" },
  invoice_number: "FT 2026/118", billed_to: { names: "Ade Okafor & Sam Reid", venue: "Quinta do Rio, Porto", event_date: "2027-06-26" },
  currency: "EUR", total: "26000.00",
  tax: { status: "not_included", rate_percent: "23", wording: "IVA não incluído" },
  category: "Venue hire",
  payments: [
    { label: "deposit 30%", amount: "7800.00", due_date: null, status: "paid", paid_date: "2026-06-15" },
    { label: "balance 70%", amount: "18200.00", due_date: "2027-05-26", status: "due", paid_date: null },
  ],
};

test("the reading module's budget lines match the app's", () => {
  assert.deepEqual(CATEGORY_NAMES, CATEGORIES);
});

test("the Quinta's invoice becomes two payments to check, with IVA flagged", () => {
  const drafts = draftsFrom(cleanScan(quinta), "Quinta do Rio", "2026-10-18");
  assert.deepEqual(drafts.map((d) => [d.title, d.amount, d.status, d.due_on, d.paid_on]), [
    ["Quinta do Rio – deposit 30%", "7800", "paid", "", "2026-06-15"],
    ["Quinta do Rio – balance 70%", "18200", "due", "2027-05-26", ""],
  ]);
  assert.deepEqual(taxFields(quinta), { tax_included: false, tax_rate_bp: 2300 });
  assert.deepEqual(missingTax(quinta, drafts, "Porto, Portugal"), { minor: 598_000, rateBp: 2300 }, "about €5,980");
  assert.equal(missingTax(quinta, drafts.map((d, i) => ({ ...d, include: i === 1 })), "Porto, Portugal")!.minor, 418_600, "only on what's being added");
});

test("amounts are read with string maths, never floating point", () => {
  assert.equal(amountToMinor("7800.00", "EUR"), 780_000);
  assert.equal(amountToMinor("0.10", "EUR"), 10);
  assert.equal(amountToMinor("655957.00", "XOF"), 655_957);
  assert.equal(amountToMinor("1.235", "TND"), 1_235);
  assert.equal(amountToMinor("12.345", "EUR"), null, "more decimals than the currency has");
  assert.equal(amountToMinor("", "EUR"), null);
  assert.equal(minorToText(780_050, "EUR"), "7800.50");
  assert.equal(minorToText(5, "EUR"), "0.05");
  assert.equal(minorToText(655_957, "XOF"), "655957");
});

test("doubtful values are cleared for the couple to fill in, not passed on", () => {
  const messy = cleanScan({
    ...quinta, currency: "eur", total: "26.000,00",
    tax: { status: "not_included", rate_percent: "23%", wording: null }, category: "Spaceship hire",
    payments: [
      { label: "  ", amount: "7.800,00", due_date: "2027-02-30", status: "unknown", paid_date: null },
      { label: "balance", amount: "18200", due_date: "2027-05-26", status: "due", paid_date: "yesterday" },
    ],
  });
  assert.equal(messy.currency, "EUR");
  assert.equal(messy.total, null);
  assert.equal(messy.tax.rate_percent, null);
  assert.equal(messy.category, null);
  assert.deepEqual(messy.payments[0], { label: "payment", amount: "", due_date: null, status: "unknown", paid_date: null });
  assert.equal(messy.payments[1].paid_date, null);
  const drafts = draftsFrom(messy, "", "2026-10-18");
  assert.equal(drafts[0].doubtful, true);
  assert.equal(drafts[0].status, "due", "unknown is treated as still to pay");
  assert.equal(drafts[0].title, "Payment");
});

test("a contract check saves every clause and the red flags", () => {
  const clause = (state: "present" | "incomplete" | "missing", evidence: string | null = null) => ({ state, evidence });
  const r = cleanContract({
    readable: true, problem: null, language: "Portuguese", supplier_name: "Quinta do Rio",
    must_haves: { payment_schedule: clause("present", "30% na reserva"), named_people: clause("incomplete", "A coordenadora Ana"), supplier_cancels: clause("missing") },
    recommended: { who: clause("present"), what: clause("present"), price_currency: clause("incomplete"), you_cancel: clause("present"), force_majeure: clause("missing"), third_parties: clause("missing"), changes_language: clause("missing") },
    red_flags: ["The deposit is non-refundable even if the venue cancels."], tax: { status: "not_included", rate_percent: "23", wording: "+ IVA" },
  });
  const row = contractRow(r);
  assert.equal(Object.keys(row.clauses).length, 10);
  assert.deepEqual(row.clauses.supplier_cancels, { state: "missing", evidence: null });
  assert.equal(row.red_flags.length, 1);
});

test("the schemas are strict: every field required, nothing extra", () => {
  const strict = (s: Record<string, unknown>): boolean => {
    if (s.type === "object") {
      const props = s.properties as Record<string, Record<string, unknown>>;
      return s.additionalProperties === false && JSON.stringify(s.required) === JSON.stringify(Object.keys(props)) && Object.values(props).every(strict);
    }
    if (s.type === "array") return strict(s.items as Record<string, unknown>);
    if (s.anyOf) return (s.anyOf as Record<string, unknown>[]).every(strict);
    return true;
  };
  assert.ok(strict(SCAN_SCHEMA));
  assert.ok(strict(CONTRACT_SCHEMA));
});

test("every failure has calm words", () => {
  assert.match(readError("ai_limit"), /add payments by hand/);
  assert.equal(readError("something new"), readError("busy"));
});

// ---------------------------------------------------------------- invoice numbers and the right wedding

test("the invoice number is kept as printed, without a label in front", () => {
  const n = (invoice_number: string | null) => cleanScan({ ...quinta, invoice_number }).invoice_number;
  assert.equal(n("FT 2026/118"), "FT 2026/118");
  assert.equal(n("INV-2027-014"), "INV-2027-014");
  assert.equal(n("NOVA-77"), "NOVA-77");
  assert.equal(n("Invoice no. 0042"), "0042");
  assert.equal(n("Factura nº 2026/31"), "2026/31");
  assert.equal(n("No. 512"), "512");
  assert.equal(n("#A-19"), "A-19");
  assert.equal(n("   "), null);
  assert.equal(n(null), null);
  assert.equal(n("x".repeat(80))!.length, 60);
});

test("who it's billed to is cleaned: real dates only, trimmed text", () => {
  const b = cleanScan({ ...quinta, billed_to: { names: "  Jade  Mensah & Daniel Clarke ", venue: "", event_date: "2027-02-30" } }).billed_to;
  assert.deepEqual(b, { names: "Jade Mensah & Daniel Clarke", venue: null, event_date: null });
});

// The tester's first wedding, and an invoice from their second.
const mayaLeo: WeddingFacts = { names: "Maya & Leo", people: ["Maya"], destination: "Lisbon", weddingDate: "2027-06-12", suppliers: ["Lisbon Feast Co"] };
const ivoryLane = { names: "Jade Mensah & Daniel Clarke", venue: "The Willowmere Estate, Kent", event_date: "2027-06-12" };

test("an invoice billed to someone else, for another venue, asks if it's the right wedding", () => {
  assert.equal(weddingMismatch(ivoryLane, mayaLeo),
    "This document looks like it's billed to Jade Mensah & Daniel Clarke and for The Willowmere Estate, Kent. This is Maya & Leo's wedding in Lisbon on 12 June 2027. Is it the right wedding?");
  assert.match(weddingMismatch({ ...ivoryLane, names: null, venue: null, event_date: "2027-08-01" }, mayaLeo)!, /for an event on 1 August 2027/);
});

test("an invoice for this wedding, or one that leaves details out, isn't questioned", () => {
  const jadeDaniel: WeddingFacts = { names: "Jade & Daniel", people: ["Jade"], destination: "The Willowmere Estate, Kent, England", weddingDate: "2027-06-12", suppliers: [] };
  assert.equal(weddingMismatch(ivoryLane, jadeDaniel), null);
  assert.equal(weddingMismatch({ names: "Mrs M. Silva", venue: null, event_date: null }, { ...mayaLeo, names: "Maya Silva & Leo Costa" }), null);
  assert.equal(weddingMismatch({ names: null, venue: null, event_date: null }, mayaLeo), null);
  // A venue that's one of the wedding's suppliers, or in the destination, is fine.
  assert.equal(weddingMismatch({ names: "Maya and Leo", venue: "Lisbon Feast Co terrace", event_date: null }, mayaLeo), null);
  assert.equal(weddingMismatch({ names: "Maya and Leo", venue: "Palácio, Lisboa", event_date: null }, { ...mayaLeo, destination: "Lisboa, Portugal" }), null);
  // No names on the wedding: names can't be compared, so they're not questioned.
  assert.equal(weddingMismatch({ names: "Jade Mensah", venue: null, event_date: null }, { ...mayaLeo, names: null, people: [] }), null);
  assert.equal(weddingMismatch(quinta.billed_to, { names: "Ade & Sam", people: ["Ade", "Sam"], destination: "Porto, Portugal", weddingDate: "2027-06-26", suppliers: ["Quinta do Rio"] }), null);
});
