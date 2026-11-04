import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  FOUNDING_PLACES, PRICES, STRIPE_VERSION, checkoutForm, currencyFor, keyKind, verifyStripeSignature,
} from "../../supabase/functions/_shared/billing.ts";
import { claimEmail } from "../../supabase/functions/_shared/promise.ts";
import { PROMISE_WORDS, priceText, promiseLastDay, promiseOpen, tierFor, TEST_MODE } from "../../src/lib/billing.ts";
import { FEATURES, FULL_APP_ADDS, PLAN_LABEL, isFeature, unlockHref } from "../../src/lib/plan.ts";

test("founding price for the first 200, then full price, tax included (Mags, 4 November 2026)", () => {
  assert.deepEqual(PRICES, {
    GBP: { founding: 2900, full: 4900 }, USD: { founding: 3900, full: 5900 }, EUR: { founding: 3500, full: 5500 },
  });
  assert.equal(FOUNDING_PLACES, 200);
  assert.deepEqual(["GBP", "USD", "EUR"].map((c) => priceText(c as "GBP", "founding")), ["£29", "US$39", "€35"]);
  assert.deepEqual(["GBP", "USD", "EUR"].map((c) => priceText(c as "GBP")), ["£49", "US$59", "€55"]);
  assert.equal(tierFor(1), "founding", "the 200th buyer, with one place left, pays the founding price");
  assert.equal(tierFor(0), "full", "the 201st pays the full price");
});

test("the database charges the same prices the app shows", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261104120000_free_core_paid_edge.sql", import.meta.url), "utf8");
  const found = Object.fromEntries([...sql.matchAll(/when '([A-Z]{3}):(founding|full)' then (\d+)/g)].map((m) => [`${m[1]}:${m[2]}`, Number(m[3])]));
  for (const [c, t] of Object.entries(PRICES)) {
    assert.equal(found[`${c}:founding`], t.founding, `${c} founding`);
    assert.equal(found[`${c}:full`], t.full, `${c} full`);
  }
  assert.match(sql, /founding_places_taken\(p_live\) < 200/);
});

test("couples pay in euros or dollars when that's their home currency, pounds otherwise", () => {
  assert.equal(currencyFor("EUR"), "EUR");
  assert.equal(currencyFor("USD"), "USD");
  assert.equal(currencyFor("GBP"), "GBP");
  assert.equal(currencyFor("NGN"), "GBP");
});

test("Stripe stays in test mode: live keys are recognised so the server can refuse them", () => {
  assert.equal(TEST_MODE, true);
  assert.equal(keyKind("sk_test_abc"), "test");
  assert.equal(keyKind("rk_test_abc"), "test");
  assert.equal(keyKind("sk_live_abc"), "live");
  assert.equal(keyKind("rk_live_abc"), "live");
  assert.equal(keyKind(""), "missing");
  assert.equal(keyKind("pk_test_abc"), "unknown");
});

test("the checkout asks Stripe to be merchant of record, with the price including tax", () => {
  const base = { tier: "founding" as const, purchaseId: "p-1", buyerId: "u-1", nowSeconds: 1_792_000_000 };
  const f = checkoutForm({ ...base, currency: "EUR", amountMinor: 3500, weddingId: "w-1", email: "ade@example.com", returnBase: "https://tondolo.app" });
  assert.equal(f.get("mode"), "payment");
  assert.equal(f.get("managed_payments[enabled]"), "true");
  assert.equal(f.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(f.get("line_items[0][price_data][unit_amount]"), "3500", "the amount the database set");
  assert.equal(f.get("metadata[purchase_id]"), "p-1");
  assert.equal(f.get("metadata[price_tier]"), "founding");
  assert.equal(f.get("expires_at"), String(1_792_000_000 + 31 * 60), "Stripe closes it after about 30 minutes, freeing the place");
  assert.equal(f.get("line_items[0][price_data][tax_behavior]"), "inclusive");
  assert.match(f.get("line_items[0][price_data][product_data][tax_code]")!, /^txcd_/);
  assert.equal(f.get("client_reference_id"), "w-1");
  assert.equal(f.get("customer_email"), "ade@example.com");
  assert.equal(f.get("success_url"), "https://tondolo.app/w/w-1/unlock?session_id={CHECKOUT_SESSION_ID}");
  assert.equal(f.get("cancel_url"), "https://tondolo.app/w/w-1/unlock?cancelled=1");
  assert.equal(checkoutForm({ ...base, currency: "GBP", amountMinor: 4900, weddingId: "w", email: null, returnBase: "x" }).has("customer_email"), false);
  assert.match(STRIPE_VERSION, /^\d{4}-\d{2}-\d{2}\./);
});

test("webhooks are accepted only with Stripe's signature, and only while fresh", async () => {
  const secret = "whsec_test_secret";
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const now = 1_792_000_000;
  const sign = (t: number, body = payload, key = secret) => createHmac("sha256", key).update(`${t}.${body}`).digest("hex");
  assert.equal(await verifyStripeSignature(payload, `t=${now},v1=${sign(now)}`, secret, now), true);
  assert.equal(await verifyStripeSignature(payload, `t=${now},v1=deadbeef,v1=${sign(now)}`, secret, now), true, "any listed v1 may match");
  assert.equal(await verifyStripeSignature(payload, `t=${now},v1=${sign(now, payload, "whsec_other")}`, secret, now), false, "wrong secret");
  assert.equal(await verifyStripeSignature(payload + " ", `t=${now},v1=${sign(now)}`, secret, now), false, "changed body");
  assert.equal(await verifyStripeSignature(payload, `t=${now - 301},v1=${sign(now - 301)}`, secret, now), false, "too old");
  assert.equal(await verifyStripeSignature(payload, null, secret, now), false, "unsigned");
  assert.equal(await verifyStripeSignature(payload, `t=${now},v1=${sign(now)}`, "", now), false, "no secret set");
});

test("the Tondolo promise: exact words, open until 30 days after the wedding, paid weddings only", () => {
  assert.equal(PROMISE_WORDS, "If Tondolo hasn't saved you more than you paid for it, tell us within 30 days after your wedding and we'll refund you in full.");
  assert.equal(promiseLastDay("2027-06-26"), "2027-07-26");
  assert.equal(promiseLastDay("2027-12-15"), "2028-01-14", "across a year end");
  assert.equal(promiseOpen(true, "2027-06-26", "2026-11-04"), true, "open from the purchase");
  assert.equal(promiseOpen(true, "2027-06-26", "2027-07-26"), true, "open on the 30th day after");
  assert.equal(promiseOpen(true, "2027-06-26", "2027-07-27"), false, "closed on the 31st");
  assert.equal(promiseOpen(false, "2027-06-26", "2026-11-04"), false, "never for a free wedding");
});

test("a promise claim goes to Mags as an email; it never says money was refunded", () => {
  const e = claimEmail({ claimId: "c-1", weddingId: "w-1", names: "Ade & Sam", weddingDate: "2027-06-26", ownerEmail: "ade@example.com",
    ownerName: "Ade", amount: "£29", tier: "founding", paidOn: "2026-11-04", session: "cs_test_1", words: "We didn't save <much>." });
  assert.equal(e.subject, "Tondolo promise claim: Ade & Sam");
  assert.match(e.text, /Paid: £29 \(founding price\) on 2026-11-04/);
  assert.match(e.text, /Nothing has been refunded/);
  assert.match(e.html, /We didn't save &lt;much&gt;\./, "the couple's words are escaped");
});

test("locked features lead to the upgrade screen, which names them", () => {
  assert.equal(unlockHref("w-1", "scan"), "/w/w-1/unlock?feature=scan");
  assert.equal(unlockHref("example", "cash", true), "/dev/money?screen=unlock&feature=cash");
  assert.equal(isFeature("contract"), true);
  assert.equal(isFeature("toString"), false, "only real features, never anything from the address bar");
  assert.deepEqual(PLAN_LABEL, { free: "Free", founding: "Full app (founding price)", full: "Full app (full price)" });
  for (const f of FULL_APP_ADDS) assert.ok(FEATURES[f], f);
});
