"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EmailSignIn } from "@/components/EmailSignIn";
import { TextField, buttonClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import { nameToSave, startingName } from "@/lib/guest.ts";
import type { Member } from "@/lib/wedding.ts";

export function KeepWithEmail({ weddingId, me }: { weddingId: string; me: Member }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [name, setName] = useState(startingName(me.display_name));

  // The name is saved before the code is sent, so it's kept even if they tap the link in the email instead.
  async function saveName(): Promise<string | undefined> {
    const value = nameToSave(name, me.display_name);
    if (!value) return undefined;
    const { error } = await supabaseBrowser().rpc("update_member", { p_member: me.id, p_role: me.role, p_display_name: value, p_payer_currency: me.payer_currency });
    return error ? "We couldn't save your name. Try again." : undefined;
  }

  if (done) {
    return (
      <div className="tn-stack">
        <p className="tn-note" role="status"><b>Your wedding is kept.</b> Sign in with this email on any phone to open it.</p>
        <Link href={`/w/${weddingId}/settings`} className={buttonClass({ block: true })}>Invite your partner</Link>
        <Link href={`/w/${weddingId}`} className={buttonClass({ variant: "secondary", block: true })}>Back to your wedding</Link>
      </div>
    );
  }
  return (
    <EmailSignIn mode="add-email" next={`/w/${weddingId}`} submitLabel="Email me a code"
      emailHint="We'll email you a code to check it's yours. No password needed."
      before={<TextField label="Your name (optional)" name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name"
        hint="How you appear to your partner and anyone you invite. You can change it later in Settings." />}
      beforeSend={saveName}
      onSignedIn={() => { setDone(true); router.refresh(); }} />
  );
}
