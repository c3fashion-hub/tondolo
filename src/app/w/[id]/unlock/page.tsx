import type { Metadata } from "next";
import { loadWedding } from "@/lib/wedding.ts";
import { TEST_MODE, currencyFor, tierFor } from "@/lib/billing.ts";
import { isFeature } from "@/lib/plan.ts";
import { UnlockView } from "./UnlockView";
import { isGuest } from "@/lib/guest.ts";

export const metadata: Metadata = { title: "The full app" };

export default async function UnlockPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ session_id?: string; cancelled?: string; feature?: string }>;
}) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const { supabase, wedding, me, user } = await loadWedding(id);
  const { data: left } = await supabase.rpc("founding_places_left", { p_live: !TEST_MODE });
  const places = Number(left ?? 0);
  return (
    <UnlockView weddingId={id} owner={me.role === "owner"} guest={isGuest(user)} unlocked={wedding.unlocked_at !== null}
      currency={currencyFor(wedding.home_currency)} tier={tierFor(places)} placesLeft={places}
      feature={isFeature(q.feature) ? q.feature : null} sessionId={q.session_id ?? null} cancelled={q.cancelled === "1"} />
  );
}
