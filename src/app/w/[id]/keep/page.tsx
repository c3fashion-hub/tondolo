import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadWedding } from "@/lib/wedding.ts";
import { GUEST_RISK, isGuest } from "@/lib/guest.ts";
import { KeepWithEmail } from "./KeepWithEmail";

export const metadata: Metadata = { title: "Keep your wedding" };

// A guest adds their email. Same account, same wedding: nothing moves, it just gets an email.
export default async function KeepPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, me } = await loadWedding(id);
  if (!isGuest(user)) redirect(`/w/${id}/settings`);
  return (
    <section className="tn-stack">
      <h1 className="tn-title">Keep your wedding</h1>
      <p className="tn-muted">{GUEST_RISK} Add your name and email to keep it in your account, open it on any phone, invite your partner and get payment reminders.</p>
      <KeepWithEmail weddingId={id} me={me} />
    </section>
  );
}
