"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EmailSignIn } from "@/components/EmailSignIn";
import { buttonClass } from "@/components/ui";

export function KeepWithEmail({ weddingId }: { weddingId: string }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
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
      onSignedIn={() => { setDone(true); router.refresh(); }} />
  );
}
