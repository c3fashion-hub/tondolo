import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/ui";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server.ts";
import { SaveWithEmail } from "./SaveWithEmail";
import { StartAsGuest } from "./StartAsGuest";

export const metadata: Metadata = { title: "Save your wedding" };

export default async function SavePage() {
  const { user } = await currentUser();
  if (user) redirect("/save/finish");
  return (
    <main className="tn-page">
      <Link href="/" className="tn-back">‹ Change your answers</Link>
      <Mark size={48} />
      <div className="tn-stack">
        <h1 className="tn-title">Save your wedding</h1>
        <p className="tn-muted">Add your email so your wedding is kept in your account, on any phone, and you can share it with your partner later.</p>
      </div>
      <SaveWithEmail />
      <StartAsGuest />
      <section className="tn-stack" style={{ gap: 6 }} aria-labelledby="try-h">
        <h2 id="try-h" className="tn-heading">Just want to look around first?</h2>
        <p className="tn-muted" style={{ margin: 0 }}>Look around an example wedding: payments, budget, the health check and the weekly briefing. Nothing is saved, and your answers stay on this phone for when you come back.</p>
        <Link href="/w/example" className="tn-btn tn-btn-secondary tn-btn-md tn-btn-block">Look around an example wedding</Link>
      </section>
    </main>
  );
}
