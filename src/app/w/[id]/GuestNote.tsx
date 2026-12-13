import Link from "next/link";
import { keepPath } from "@/lib/guest.ts";

// Shown on every screen of a wedding set up without an email, until one is added.
export function GuestNote({ weddingId }: { weddingId: string }) {
  return (
    <aside className="tn-note" aria-label="Your wedding isn't kept yet">
      <b>Your wedding is only on this phone.</b> Add your email to keep it safe and open it anywhere.{" "}
      <Link href={keepPath(weddingId)}>Add your email</Link>
    </aside>
  );
}
