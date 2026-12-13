import { notFound } from "next/navigation";
import { PaymentsView } from "@/app/w/[id]/payments/PaymentsView";
import { BudgetView } from "@/app/w/[id]/budget/BudgetView";
import { OverviewView } from "@/app/w/[id]/OverviewView";
import { HealthView } from "@/app/w/[id]/health/HealthView";
import { SupplierView } from "@/app/w/[id]/suppliers/[sid]/SupplierView";
import { CashView } from "@/app/w/[id]/cash/CashView";
import { RateBook } from "@/lib/rates.ts";
import { protectionFor } from "@/lib/protection.ts";
import { ScanPreview } from "./ScanPreview";
import { Settings } from "@/app/w/[id]/settings/Settings";
import { can } from "@/lib/roles.ts";
import { NotesView } from "@/app/w/[id]/notes/NotesView";
import { BriefingView } from "@/app/w/[id]/briefing/BriefingView";
import { GuestNote } from "@/app/w/[id]/GuestNote";
import { KeepWithEmail } from "@/app/w/[id]/keep/KeepWithEmail";
import { UnlockView } from "@/app/w/[id]/unlock/UnlockView";
import { isFeature } from "@/lib/plan.ts";
import {
  BOOKINGS, BUDGETS, CONTRACT_CHECKS, DESTINATION, NOTES, PAYMENTS, PEOPLE, RATES, REMINDERS, SUPPLIERS, TODAY, WEDDING_DATE,
} from "@/lib/example/wedding.ts";
import styles from "@/app/w/[id]/shell.module.css";

// Local preview of the money screens with the example wedding. Never served on the live site.
// ?screen=scan&id=other shows an invoice billed to a different wedding.
// ?screen=overview | first | keep | health | budget | cash | scan | contract | settings | notes | briefing | unlock | supplier&id=s-rita, or payments by default.
// Add &free=1 to see the example wedding on the free plan, with the paid edge locked. The upgrade
// screen takes &feature=<a locked feature> and &price=full (after the 200 founding places).
export default async function MoneyPreview({ searchParams }: { searchParams: Promise<{ screen?: string; id?: string; free?: string; feature?: string; price?: string; guest?: string }> }) {
  const { screen, id, free, feature, price, guest: guestParam } = await searchParams; // read first, so this page is built per request
  const guest = guestParam === "1"; // a wedding set up without an email
  if (process.env.TONDOLO_PREVIEW !== "1") notFound();
  const common = {
    weddingId: "example", home: "GBP", today: TODAY, destination: DESTINATION, weddingDate: WEDDING_DATE,
    payments: PAYMENTS, budgets: BUDGETS, suppliers: SUPPLIERS, checks: CONTRACT_CHECKS, bookings: BOOKINGS, rates: RATES,
  };
  const paid = free !== "1";
  let view;
  if (screen === "overview") view = <OverviewView {...common} names="Ade & Sam" couple unlocked={paid} preview reminders={REMINDERS} emails />;
  else if (screen === "first") view = <OverviewView {...common} names="Ade & Sam" couple payments={[]} guest={guest} />;
  else if (screen === "health") view = <HealthView {...common} />;
  else if (screen === "scan" || screen === "contract") view = <ScanPreview mode={screen} other={id === "other"} />;
  else if (screen === "settings") {
    const wedding = { id: "example", home_currency: "GBP", wedding_date: WEDDING_DATE, destination: DESTINATION, names: "Ade & Sam", rough_budget_minor: 5_800_000, starter_used: true, unlocked_at: paid ? "2026-10-01" : null };
    const members = PEOPLE.map((m) => ({ id: m.id, user_id: m.id, role: m.role, status: "active" as const, display_name: m.name, invite_email: null, invite_expires_at: null, payer_currency: m.payer_currency }));
    view = <Settings wedding={wedding} me={members[0]} members={members} myEmail={guest ? "" : "ade@example.com"} guest={guest} rights={can("owner")} today={TODAY} preview
      checkin={{ day: 7, at_time: "19:00", second_day: 3, time_zone: "Europe/London" }} emails={{ reminders: true, weekly: false }} plan={paid ? "founding" : "free"} />;
  }
  else if (screen === "notes") view = <NotesView weddingId="example" home="GBP" today={TODAY} unlocked={paid} notes={NOTES} reminders={REMINDERS} suppliers={SUPPLIERS} payments={PAYMENTS} preview />;
  else if (screen === "briefing") {
    view = <BriefingView {...common} name="Ade" meId="m-ade" unlocked={paid} people={PEOPLE} reminders={REMINDERS} preview closeHref="/dev/money?screen=overview"
      checkin={{ day: 7, at_time: "19:00", second_day: 3, time_zone: "Europe/London" }} />;
  }
  else if (screen === "keep") view = (
    <section className="tn-stack"><h1 className="tn-title">Keep your wedding</h1>
      <KeepWithEmail weddingId="example" me={{ id: "m-ade", user_id: "m-ade", role: "owner", status: "active", display_name: "You", invite_email: null, invite_expires_at: null, payer_currency: null }} /></section>
  );
  else if (screen === "unlock") view = <UnlockView weddingId="example" owner unlocked={false} currency="GBP" tier={price === "full" ? "full" : "founding"} placesLeft={price === "full" ? 0 : 137}
    feature={isFeature(feature) ? feature : null} sessionId={null} cancelled={false} preview guest={guest} />;
  else if (screen === "cash") view = <CashView {...common} preview />;
  else if (screen === "supplier") {
    const sup = SUPPLIERS.find((x) => x.id === id) ?? SUPPLIERS[0];
    const protection = protectionFor(sup, PAYMENTS, CONTRACT_CHECKS, BOOKINGS, WEDDING_DATE, "GBP", new RateBook(RATES), TODAY);
    view = <SupplierView {...common} protection={protection} payments={PAYMENTS.filter((p) => p.supplier_id === sup.id)}
      bookings={BOOKINGS.filter((b) => b.supplier_id === sup.id)} documents={[]} suppliers={SUPPLIERS} unlocked={paid} preview />;
  }
  else if (screen === "budget") view = <BudgetView weddingId="example" home="GBP" names="Ade & Sam" totalBudget={5_800_000} payments={PAYMENTS} budgets={BUDGETS} people={PEOPLE} rates={RATES} today={TODAY} unlocked={paid} preview />;
  else view = <PaymentsView {...common} unlocked={paid} preview people={PEOPLE} me={{ id: "m-ade", role: "owner" }} seeAll />;
  return (
    <div className={styles.shell}>
      <div className={styles.content}>{guest ? <GuestNote weddingId="example" /> : null}{view}</div>
    </div>
  );
}
