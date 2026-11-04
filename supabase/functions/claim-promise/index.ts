// Claims the Tondolo promise for one paid wedding: records the claim and emails it to Mags (to
// PROMISE_TO, help@tondolo.app by default), with the couple's address as reply-to. It never refunds
// anything; Mags decides and refunds in Stripe herself. Only the owner, who paid, can claim, from
// the purchase until 30 days after the wedding date.
import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { money } from "../_shared/money.ts";
import { claimEmail } from "../_shared/promise.ts";
import { cors, reply, todayIn } from "../_shared/http.ts";

const FROM = Deno.env.get("REMINDER_FROM") ?? "Tondolo <hello@tondolo.app>";
const TO = Deno.env.get("PROMISE_TO") ?? "help@tondolo.app";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { error: "method" });
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return reply(req, 503, { error: "not_configured" });
  const auth = req.headers.get("Authorization");
  if (!auth) return reply(req, 401, { error: "signed_out" });

  let body: { wedding_id?: string; words?: string };
  try { body = await req.json(); } catch { return reply(req, 400, { error: "bad_request" }); }
  const words = typeof body.words === "string" ? body.words.trim() : "";
  if (!body.wedding_id || !/^[0-9a-f-]{36}$/i.test(body.wedding_id) || !words) return reply(req, 400, { error: "bad_request" });
  if (words.length > 2000) return reply(req, 413, { error: "too_long" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: { user } } = await db.auth.getUser();
  if (!user?.email) return reply(req, 401, { error: "signed_out" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const { data: claimId, error } = await admin.rpc("record_promise_claim", {
    p_wedding: body.wedding_id, p_owner: user.id, p_words: words, p_today: todayIn("Europe/London"),
  });
  if (error) {
    for (const [code, status] of [["not_owner", 403], ["promise_closed", 409], ["already_claimed", 409]] as const) {
      if (error.message.includes(code)) return reply(req, status, { error: code });
    }
    console.error("claim-promise: couldn't record", error.message);
    return reply(req, 500, { error: "server" });
  }

  const [{ data: w }, { data: p }, { data: me }] = await Promise.all([
    admin.from("weddings").select("id, names, wedding_date").eq("id", body.wedding_id).single(),
    admin.from("purchases").select("amount_minor, currency, price_tier, paid_at, stripe_session_id").eq("wedding_id", body.wedding_id).eq("status", "paid").order("paid_at").limit(1).maybeSingle(),
    admin.from("members").select("display_name").eq("wedding_id", body.wedding_id).eq("user_id", user.id).eq("status", "active").maybeSingle(),
  ]);
  const email = claimEmail({
    claimId, weddingId: w!.id, names: w!.names, weddingDate: w!.wedding_date, ownerEmail: user.email, ownerName: me?.display_name ?? "The owner",
    amount: p ? money(p.amount_minor, p.currency, 2) : "not recorded", tier: p?.price_tier ?? "full", paidOn: p?.paid_at?.slice(0, 10) ?? null,
    session: p?.stripe_session_id ?? null, words,
  });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [TO], reply_to: user.email, subject: email.subject, text: email.text, html: email.html }),
  });
  if (!res.ok) {
    console.error("claim-promise: Resend answered", res.status, await res.text());
    await admin.from("promise_claims").delete().eq("id", claimId); // not sent, so they can try again
    return reply(req, 502, { error: "busy" });
  }
  await admin.from("promise_claims").update({ emailed_at: new Date().toISOString() }).eq("id", claimId);
  return reply(req, 200, { sent: true });
});
