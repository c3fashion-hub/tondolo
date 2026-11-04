"use client";

import { useState, type FormEvent } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Button } from "@/components/ui";
import { Sheet } from "@/components/Sheet";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import { PROMISE_WORDS } from "@/lib/billing.ts";

const ERRORS: Record<string, string> = {
  not_owner: "Only the person who paid for Tondolo can claim the promise.",
  promise_closed: "The promise ended 30 days after your wedding, so we can't take a claim now. Email help@tondolo.app if you'd like to talk.",
  already_claimed: "We've already got your claim and will reply by email.",
  not_configured: "We couldn't send your claim just now. Email help@tondolo.app instead.",
};

// Claiming the Tondolo promise: the owner tells us in their own words, and the claim is emailed to
// Tondolo. Nothing is refunded automatically; a person reads every claim and replies.
export function PromiseSheet({ open, weddingId, email, onClose, preview }: {
  open: boolean; weddingId: string; email: string; onClose: () => void; preview?: boolean;
}) {
  const [words, setWords] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!words.trim()) { setError("Tell us in a few words what happened."); return; }
    if (preview) { setSent(true); return; }
    setBusy(true); setError("");
    const { error: err } = await supabaseBrowser().functions.invoke("claim-promise", { body: { wedding_id: weddingId, words } });
    setBusy(false);
    if (!err) { setSent(true); return; }
    let code = "";
    if (err instanceof FunctionsHttpError) { try { code = (await err.context.json()).error ?? ""; } catch { /* keep the default */ } }
    setError(ERRORS[code] ?? "We couldn't send your claim just now. Try again in a minute, or email help@tondolo.app.");
  }

  return (
    <Sheet open={open} title="Claim the Tondolo promise" onClose={onClose} closeLabel={sent ? "Done" : "Close"}>
      {sent ? (
        <p role="status">Thank you. We&rsquo;ve got your claim and will reply by email to {email}. Nothing else changes in your wedding.</p>
      ) : (
        <form className="tn-stack" onSubmit={send} noValidate>
          <blockquote style={{ margin: 0, fontWeight: 600 }}>{PROMISE_WORDS}</blockquote>
          <div className="tn-field">
            <label className="tn-field-label" htmlFor="promise-words">Tell us what happened</label>
            <textarea id="promise-words" className="tn-input" style={{ padding: "10px 12px", minHeight: 110 }} maxLength={2000}
              value={words} onChange={(e) => setWords(e.target.value)} aria-describedby="promise-hint" />
            <em id="promise-hint" className="tn-field-hint">A few words is enough. We read every claim and reply by email to {email}.</em>
          </div>
          {error ? <p className="tn-alert" role="alert">{error}</p> : null}
          <Button type="submit" block disabled={busy}>{busy ? "Sending…" : "Send my claim"}</Button>
        </form>
      )}
    </Sheet>
  );
}
