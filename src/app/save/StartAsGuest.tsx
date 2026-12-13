"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import { GUEST_RISK, guestStartError } from "@/lib/guest.ts";

// Set up the wedding without an email: a guest account on this phone, which can get an email later.
export function StartAsGuest() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function start() {
    setBusy(true); setError(undefined);
    const { error } = await supabaseBrowser().auth.signInAnonymously();
    if (error) { setBusy(false); setError(guestStartError(error.code, error.status)); return; }
    router.replace("/save/finish");
  }

  return (
    <section className="tn-stack" style={{ gap: 6 }} aria-labelledby="guest-h">
      <h2 id="guest-h" className="tn-heading">Or carry on without an email</h2>
      <p className="tn-muted" style={{ margin: 0 }}>Plan your payments and budget straight away. {GUEST_RISK} You can add your email at any time, and you&rsquo;ll need one to invite your partner or get the full app.</p>
      {error ? <p className="tn-alert" role="alert">{error}</p> : null}
      <Button variant="secondary" block onClick={start} disabled={busy}>{busy ? "Starting…" : "Carry on without an email"}</Button>
    </section>
  );
}
