// The Tondolo promise (Mags, 4 November 2026): a refund promise only, in these exact words. A claim
// is emailed to Mags; nothing is ever refunded automatically. Plain TypeScript (Deno and Node).

export const PROMISE_WORDS =
  "If Tondolo hasn't saved you more than you paid for it, tell us within 30 days after your wedding and we'll refund you in full.";

export const PROMISE_DAYS = 30;

// The day the promise closes: 30 days after the wedding date. Dates are YYYY-MM-DD.
export function promiseLastDay(weddingDate: string): string {
  const d = new Date(`${weddingDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + PROMISE_DAYS);
  return d.toISOString().slice(0, 10);
}

// Open from the purchase until 30 days after the wedding date, inclusive. Only for paid weddings.
export const promiseOpen = (paid: boolean, weddingDate: string, today: string) =>
  paid && today <= promiseLastDay(weddingDate);

export type ClaimFacts = {
  claimId: string; weddingId: string; names: string | null; weddingDate: string;
  ownerEmail: string; ownerName: string; amount: string; tier: string; paidOn: string | null;
  session: string | null; words: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// The email Mags receives. The couple's address is the reply-to, so she can answer them directly.
export function claimEmail(f: ClaimFacts): { subject: string; text: string; html: string } {
  const who = f.names || "A couple";
  const rows: [string, string][] = [
    ["Couple", who], ["Wedding date", f.weddingDate], ["Claimed by", `${f.ownerName} <${f.ownerEmail}>`],
    ["Paid", `${f.amount} (${f.tier === "founding" ? "founding price" : "full price"})${f.paidOn ? ` on ${f.paidOn}` : ""}`],
    ["Stripe checkout", f.session ?? "not recorded"], ["Wedding id", f.weddingId], ["Claim id", f.claimId],
  ];
  const text = [
    `${who} have claimed the Tondolo promise.`, "",
    ...rows.map(([k, v]) => `${k}: ${v}`), "",
    "What they said:", f.words, "",
    "Nothing has been refunded. If you agree, refund the payment in Stripe yourself. Reply to this email to answer them.",
  ].join("\n");
  const html = `<p>${esc(who)} have claimed the Tondolo promise.</p>
<table>${rows.map(([k, v]) => `<tr><th align="left" style="padding-right:12px">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
<p><b>What they said:</b></p><p style="white-space:pre-wrap">${esc(f.words)}</p>
<p>Nothing has been refunded. If you agree, refund the payment in Stripe yourself. Reply to this email to answer them.</p>`;
  return { subject: `Tondolo promise claim: ${who}`, text, html };
}
