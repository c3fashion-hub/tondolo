import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/ui";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server.ts";
import { SignInForm } from "./SignInForm";
import { isGuest } from "@/lib/guest.ts";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { user } = await currentUser();
  // A guest may want to sign in to an account they already have; anyone else goes to their wedding.
  if (user && !isGuest(user)) redirect("/home");
  return (
    <main className="tn-page">
      <Link href="/" className="tn-back">‹ Back</Link>
      <Mark size={48} />
      <div className="tn-stack">
        <h1 className="tn-title">Sign in</h1>
        <p className="tn-muted">Use the email you saved your wedding with, or the one you were invited with.</p>
      </div>
      {isGuest(user) ? (
        <p className="tn-note"><b>You&rsquo;re using Tondolo without an email on this phone.</b> If you sign in to another account, the wedding you started here can&rsquo;t be opened again. To keep it, <Link href="/home">go back to it</Link> and add your email instead.</p>
      ) : null}
      {error ? <p className="tn-alert" role="alert">That sign-in link has expired or was already used. Ask for a new code below.</p> : null}
      <SignInForm />
    </main>
  );
}
