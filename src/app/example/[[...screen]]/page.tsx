import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { buttonClass } from "@/components/ui";
import { PaymentsView } from "@/app/w/[id]/payments/PaymentsView";
import { BudgetView } from "@/app/w/[id]/budget/BudgetView";
import { OverviewView } from "@/app/w/[id]/OverviewView";
import { HealthView } from "@/app/w/[id]/health/HealthView";
import { SupplierView } from "@/app/w/[id]/suppliers/[sid]/SupplierView";
import { CashView } from "@/app/w/[id]/cash/CashView";
import { NotesView } from "@/app/w/[id]/notes/NotesView";
import { BriefingView } from "@/app/w/[id]/briefing/BriefingView";
import { WeddingTabs } from "@/app/w/[id]/WeddingTabs";
import { RateBook } from "@/lib/rates.ts";
import { protectionFor } from "@/lib/protection.ts";
import { EXAMPLE_ID } from "@/lib/example/mode.ts";
import * as EXAMPLE from "@/lib/example/wedding.ts";
import { exampleShift, shiftDates } from "@/lib/example/shift.ts";
import { todayIn } from "@/lib/dates.ts";
import shell from "@/app/w/[id]/shell.module.css";

export const metadata: Metadata = { title: "Example wedding" };

// Look around without an email (user test, 1 December 2026): Ade and Sam's wedding in Porto, with
// the full app, at /w/example/… (the proxy serves those addresses from here, so every link inside
// the screens works). Nothing on these screens is saved or sent anywhere.
export default async function ExampleWedding({ params }: { params: Promise<{ screen?: string[] }> }) {
  const { screen = [] } = await params;
  const [page, id] = screen;
  // Worked out on each visit, so the example always reads as if it were this week (user test).
  await connection();
  const {
    BOOKINGS, BUDGETS, CONTRACT_CHECKS, DESTINATION, NOTES, PAYMENTS, PEOPLE, RATES, REMINDERS, SUPPLIERS, TODAY, WEDDING_DATE,
  } = shiftDates({ ...EXAMPLE }, exampleShift(todayIn()));
  const common = {
    weddingId: EXAMPLE_ID, home: "GBP", today: TODAY, destination: DESTINATION, weddingDate: WEDDING_DATE,
    payments: PAYMENTS, budgets: BUDGETS, suppliers: SUPPLIERS, checks: CONTRACT_CHECKS, bookings: BOOKINGS, rates: RATES,
  };
  let view;
  if (!page) view = <OverviewView {...common} names="Ade & Sam" couple unlocked preview reminders={REMINDERS} emails />;
  else if (page === "payments" && !id) view = <PaymentsView {...common} names="Ade & Sam" unlocked preview people={PEOPLE} me={{ id: "m-ade", role: "owner" }} seeAll />;
  else if (page === "budget" && !id) view = <BudgetView weddingId={EXAMPLE_ID} home="GBP" names="Ade & Sam" totalBudget={5_800_000} payments={PAYMENTS} budgets={BUDGETS} people={PEOPLE} rates={RATES} today={TODAY} unlocked preview />;
  else if (page === "notes" && !id) view = <NotesView weddingId={EXAMPLE_ID} home="GBP" today={TODAY} unlocked notes={NOTES} reminders={REMINDERS} suppliers={SUPPLIERS} payments={PAYMENTS} preview />;
  else if (page === "health" && !id) view = <HealthView {...common} />;
  else if (page === "cash" && !id) view = <CashView {...common} preview />;
  else if (page === "briefing" && !id) {
    return <BriefingView {...common} name="Ade" meId="m-ade" unlocked people={PEOPLE} reminders={REMINDERS} preview
      checkin={{ day: 7, at_time: "19:00", second_day: 3, time_zone: "Europe/London" }} />;
  } else if (page === "suppliers" && id) {
    const sup = SUPPLIERS.find((x) => x.id === id);
    if (!sup) notFound();
    const protection = protectionFor(sup, PAYMENTS, CONTRACT_CHECKS, BOOKINGS, WEDDING_DATE, "GBP", new RateBook(RATES), TODAY);
    view = <SupplierView {...common} protection={protection} payments={PAYMENTS.filter((p) => p.supplier_id === sup.id)}
      bookings={BOOKINGS.filter((b) => b.supplier_id === sup.id)} documents={[]} suppliers={SUPPLIERS} unlocked preview />;
  } else if (page === "settings" && !id) {
    view = (
      <section className={shell.card}>
        <h1 className="tn-title">Settings</h1>
        <p>In your own wedding, this is where you invite your partner, pick a weekly check-in time and choose your email reminders.</p>
        <Link href="/" className={buttonClass({ block: true })}>Set up your wedding</Link>
      </section>
    );
  } else notFound();

  return (
    <div className={shell.shell}>
      <div className={shell.content}>
        <aside className="tn-note" aria-label="About this example">
          <b>You&rsquo;re looking around an example wedding.</b> Try anything: nothing here is saved, and you don&rsquo;t need an email.{" "}
          <Link href="/">Set up your own wedding</Link>
        </aside>
        {view}
      </div>
      <div className={shell.tabs}>
        <WeddingTabs weddingId={EXAMPLE_ID} showBudget showNotes />
      </div>
    </div>
  );
}
