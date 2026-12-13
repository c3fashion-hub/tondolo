// Starts a Stripe Checkout for one wedding, and reports when Stripe's webhook has unlocked it. Only
// the wedding's owner can buy. The database sets the price (founding or full), never the app. A live
// Stripe key is refused until Mags says go live. The key never leaves the server.
import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { PRICE_CURRENCIES, STRIPE_VERSION, checkoutForm, keyKind, type PriceCurrency } from "../_shared/billing.ts";
import { allowedOrigin, cors, reply } from "../_shared/http.ts";

const APP = (Deno.env.get("APP_URL") ?? "https://tondolo.app").replace(/\/$/, "");
const ID = /^[0-9a-f-]{36}$/i;

async function stripe(path: string, key: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Stripe-Version": STRIPE_VERSION, "Content-Type": "application/x-www-form-urlencoded", ...(init.headers ?? {}) },
  });
  return { ok: res.ok, status: res.status, body: await res.json() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { error: "method" });
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  const kind = keyKind(key);
  if (kind === "live") { console.error("checkout: a live Stripe key is set; refusing until Mags says go live"); return reply(req, 503, { error: "live_key_refused" }); }
  if (kind !== "test") return reply(req, 503, { error: "not_configured" });
  const auth = req.headers.get("Authorization");
  if (!auth) return reply(req, 401, { error: "signed_out" });

  let body: { action?: string; wedding_id?: string; currency?: string; session_id?: string };
  try { body = await req.json(); } catch { return reply(req, 400, { error: "bad_request" }); }
  if (!body.wedding_id || !ID.test(body.wedding_id)) return reply(req, 400, { error: "bad_request" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: { user } } = await db.auth.getUser();
  if (!user) return reply(req, 401, { error: "signed_out" });
  const { data: role } = await db.rpc("member_role_in", { w: body.wedding_id });
  const { data: wedding } = await db.from("weddings").select("id, unlocked_at").eq("id", body.wedding_id).maybeSingle();
  if (!role || !wedding) return reply(req, 404, { error: "not_found" });

  if (body.action === "confirm") {
    // The buyer is back from Stripe. Only Stripe's signed webhook unlocks the wedding; this just
    // reports whether it has yet, so the app can wait for it.
    if (!body.session_id || !/^cs_test_[A-Za-z0-9]+$/.test(body.session_id)) return reply(req, 400, { error: "bad_request" });
    const { data: purchase } = await admin.from("purchases").select("wedding_id, status").eq("stripe_session_id", body.session_id).maybeSingle();
    if (!purchase || purchase.wedding_id !== wedding.id) return reply(req, 404, { error: "not_found" });
    return reply(req, 200, { unlocked: !!wedding.unlocked_at, status: purchase.status });
  }

  // Starting a checkout: the owner only, once. The database works out the price and holds a
  // founding place if one is left; the app never sets the amount.
  if (role !== "owner") return reply(req, 403, { error: "not_owner" });
  // A guest (no email yet) adds one first: the receipt and the full app are kept with it.
  if (user.is_anonymous) return reply(req, 403, { error: "add_email" });
  if (wedding.unlocked_at) return reply(req, 409, { error: "already_unlocked" });
  const currency = String(body.currency ?? "").toUpperCase() as PriceCurrency;
  if (!PRICE_CURRENCIES.includes(currency)) return reply(req, 400, { error: "bad_request" });
  const origin = req.headers.get("Origin") ?? "";
  const returnBase = allowedOrigin(origin) ? origin : APP;

  // Close any checkout this wedding left open, so it can't be paid twice or hold a second place.
  const { data: open } = await admin.from("purchases").select("stripe_session_id").eq("wedding_id", wedding.id).eq("status", "open").not("stripe_session_id", "is", null);
  for (const o of open ?? []) {
    const x = await stripe(`checkout/sessions/${o.stripe_session_id}/expire`, key!, { method: "POST" });
    if (x.ok || x.body?.error?.code === "resource_missing") await admin.rpc("expire_purchase", { p_session: o.stripe_session_id });
  }

  const { data: held, error: holdError } = await admin.rpc("begin_purchase", { p_wedding: wedding.id, p_buyer: user.id, p_currency: currency, p_live: false });
  const p = Array.isArray(held) ? held[0] : held;
  if (holdError || !p) {
    if (holdError?.message.includes("already_unlocked")) return reply(req, 409, { error: "already_unlocked" });
    console.error("checkout: couldn't start the purchase", holdError?.message);
    return reply(req, 500, { error: "server" });
  }

  const s = await stripe("checkout/sessions", key!, {
    method: "POST",
    headers: { "Idempotency-Key": p.purchase_id },
    body: checkoutForm({ currency, amountMinor: Number(p.amount_minor), tier: p.price_tier, purchaseId: p.purchase_id, weddingId: wedding.id, buyerId: user.id, email: user.email ?? null, returnBase }),
  });
  if (!s.ok) {
    console.error("checkout: Stripe refused", s.status, s.body?.error?.code, s.body?.error?.message);
    await admin.rpc("cancel_purchase", { p_purchase: p.purchase_id });
    return reply(req, 502, { error: "busy" });
  }
  const { error } = await admin.rpc("attach_purchase_session", { p_purchase: p.purchase_id, p_session: s.body.id });
  if (error) { console.error("checkout: couldn't record the session", error.message); return reply(req, 500, { error: "server" }); }
  return reply(req, 200, { url: s.body.url, price_tier: p.price_tier, amount_minor: Number(p.amount_minor) });
});
