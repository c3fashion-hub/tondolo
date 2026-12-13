"use client";

import { useState, type FormEvent } from "react";
import { Sheet } from "@/components/Sheet";
import { Button, TextField } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import type { Member } from "@/lib/wedding.ts";

// Your own name, as everyone on the wedding sees it and as the briefing and emails greet you.
// Your place stays the same: the database lets the couple change a name, never the owner's place.
export function NameSheet({ me, open, onClose, onDone, preview }: { me: Member; open: boolean; onClose: () => void; onDone: () => void; preview?: boolean }) {
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    if (!name) { setError("Add your name."); return; }
    if (preview) { onDone(); return; }
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("update_member", { p_member: me.id, p_role: me.role, p_display_name: name, p_payer_currency: me.payer_currency });
    setBusy(false);
    if (error) { setError("We couldn't save that. Try again."); return; }
    setError(undefined);
    onDone();
  }

  return (
    <Sheet open={open} title="Your name" onClose={() => { setError(undefined); onClose(); }}>
      <form className="tn-stack" onSubmit={save} noValidate key={open ? "open" : "closed"}>
        <TextField label="Your name" name="name" defaultValue={me.display_name} maxLength={60} autoComplete="given-name"
          hint="How you appear to everyone on your wedding, and how we greet you." />
        {error ? <p className="tn-alert" role="alert">{error}</p> : null}
        <Button type="submit" block disabled={busy}>{busy ? "Saving…" : "Save your name"}</Button>
      </form>
    </Sheet>
  );
}
