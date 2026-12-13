"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Icon, LockedLink, PaymentRow } from "@/components/ui";
import { unlockHref } from "@/lib/plan.ts";
import { RatesNotice } from "@/components/RatesNotice";
import { RateBook, type RateRow } from "@/lib/rates.ts";
import { formatMinor } from "@/lib/money.ts";
import { formatShortDate } from "@/lib/dates.ts";
import { homeValue, searchPayments, statusOf, METHOD_LABEL, type Payment } from "@/lib/payments.ts";
import type { PersonOption } from "@/lib/money-data.ts";
import type { Role } from "@/lib/roles.ts";
import { protectionFor, type BookingConfirmation, type ContractCheck } from "@/lib/protection.ts";
import { SupplierList } from "@/components/health/SupplierList";
import { PaySafelySheet } from "@/components/protect/PaySafelySheet";
import { contractGaps, type Supplier } from "@/lib/protection.ts";
import { languageFor } from "@/lib/messages.ts";
import { cashPlan } from "@/lib/cash.ts";
import Link from "next/link";
import { useEffect } from "react";
import { ScanSheet } from "@/components/scan/ScanSheet";
import type { Mode } from "@/lib/scan-client.ts";
import { PaymentSheet, type PaymentChange } from "./PaymentSheet";
import { supplierNameFrom } from "@/lib/suppliers.ts";
import { isExample } from "@/lib/example/mode.ts";
import { PaidSheet } from "./PaidSheet";
import styles from "./payments.module.css";

export type ViewProps = {
  weddingId: string; home: string; unlocked: boolean; payments: Payment[]; people: PersonOption[];
  suppliers: Supplier[]; rates: RateRow[]; me: { id: string; role: Role }; seeAll: boolean; today: string;
  weddingDate: string; destination: string | null; checks: ContractCheck[]; bookings: BookingConfirmation[];
  names?: string | null; preview?: boolean;
};


export function PaymentsView(props: ViewProps) {
  const { home, today, people, unlocked } = props;
  // What's on screen: the server's rows, plus anything just saved here until the refresh brings it.
  const [payments, setPayments] = useState(props.payments);
  useEffect(() => setPayments(props.payments), [props.payments]);
  const [suppliers, setSuppliers] = useState(props.suppliers);
  useEffect(() => setSuppliers(props.suppliers), [props.suppliers]);
  const [flash, setFlash] = useState("");
  const router = useRouter();
  const book = useMemo(() => new RateBook(props.rates), [props.rates]);
  const [editing, setEditing] = useState<Payment | "new" | null>(null);
  const [paying, setPaying] = useState<Payment | null>(null);
  const [safely, setSafely] = useState<Payment | null>(null);
  const [scanning, setScanning] = useState<Mode | null>(null);
  const [source, setSource] = useState<"camera" | "files">("files");
  const [query, setQuery] = useState("");
  // "Scan a quote or invoice" on the first-open screen lands here with ?scan=1.
  useEffect(() => {
    if (props.seeAll && new URLSearchParams(window.location.search).get("scan") === "1") {
      if (unlocked) { setSource("camera"); setScanning("scan"); } else router.replace(unlockHref(props.weddingId, "scan", props.preview));
    }
  }, [props.seeAll, unlocked, props.weddingId, props.preview, router]);
  const done = (change?: PaymentChange) => {
    setEditing(null); setPaying(null); setSafely(null);
    if (change?.saved) {
      const saved = change.saved;
      setPayments((ps) => (ps.some((p) => p.id === saved.id) ? ps.map((p) => (p.id === saved.id ? saved : p)) : [...ps, saved]));
      // A supplier the save just created shows under Your suppliers straight away too.
      if (saved.supplier_id && !suppliers.some((s) => s.id === saved.supplier_id)) {
        const name = supplierNameFrom(saved.title);
        if (name) setSuppliers((ss) => [...ss, { id: saved.supplier_id!, name }]);
      }
      setFlash(`Saved: ${saved.title}, ${formatMinor(saved.amount_minor, saved.currency)}${saved.status === "paid" ? ", paid" : saved.due_on ? `, due ${formatShortDate(saved.due_on)}` : ""}.`);
    } else if (change?.removed) {
      const gone = payments.find((p) => p.id === change.removed);
      setPayments((ps) => ps.filter((p) => p.id !== change.removed));
      setFlash(gone ? `Deleted: ${gone.title}.` : "Deleted.");
    }
    // The example wedding saves nothing, and a refresh would bring back its own payments in place of these.
    if (!isExample(props.weddingId)) router.refresh();
  };

  const nameOfSupplier = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? null;
  const found = searchPayments(payments, query, nameOfSupplier);
  const searching = query.trim() !== "";
  const real = found.filter((p) => !p.is_estimate);
  const upcoming = real.filter((p) => p.status === "due").sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
  const planned = found.filter((p) => p.is_estimate).sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
  const paid = real.filter((p) => p.status === "paid").sort((a, b) => (b.paid_on ?? "").localeCompare(a.paid_on ?? ""));
  const protections = props.seeAll
    ? suppliers.map((s) => protectionFor(s, payments, props.checks, props.bookings, props.weddingDate, home, book, today)).filter((s) => s.committed > 0)
    : [];
  const cash = props.seeAll ? cashPlan(payments, props.weddingDate) : null;
  const supplierOf = (p: Payment) => suppliers.find((s) => s.id === p.supplier_id) ?? null;
  const protectionOf = (p: Payment) => protections.find((s) => s.supplier.id === p.supplier_id) ?? null;
  const nameOf = (id: string | null) => (id ? people.find((m) => m.id === id)?.name : null);

  function row(p: Payment) {
    const s = statusOf(p, today);
    const v = homeValue(p, home, book, today);
    const converted = p.currency === home ? undefined
      : v === null ? (p.status === "paid" ? "rate on the day paid coming soon" : "rate coming soon")
      : `${formatMinor(v, home, { whole: true })} ${p.status === "paid" ? "locked" : "today"}`;
    const when = p.status === "paid"
      ? `paid ${p.paid_on ? formatShortDate(p.paid_on) : ""}${p.method ? ` · ${METHOD_LABEL[p.method]}` : ""}`
      : p.due_on ? `due ${formatShortDate(p.due_on)}` : "";
    const payer = nameOf(p.paying_member_id);
    const detail = [p.invoice_number ? `Invoice ${p.invoice_number}` : null, p.category, when, payer ? `${payer} is paying` : null].filter(Boolean).join(", ");
    return (
      <PaymentRow key={p.id} title={p.title} detail={detail} status={s?.label} tone={s?.tone}
        amount={formatMinor(p.amount_minor, p.currency)} converted={converted}>
        {p.status === "due" && !p.is_estimate ? (unlocked
          ? <Button size="sm" onClick={() => setSafely(p)} aria-label={`Pay this safely: ${p.title}`}>Pay this safely</Button>
          : <LockedLink weddingId={props.weddingId} feature="pay_safely" size="sm" preview={props.preview} />
        ) : null}
        <Button variant="secondary" size="sm" onClick={() => setEditing(p)} aria-label={`${p.is_estimate ? "Replace with a real quote" : "Edit"}: ${p.title}`}>
          {p.is_estimate ? "Replace with a real quote" : "Edit"}
        </Button>
        {p.status === "due" && !p.is_estimate ? (
          <Button variant="secondary" size="sm" onClick={() => setPaying(p)} aria-label={`Mark as paid: ${p.title}`}>Mark as paid</Button>
        ) : null}
      </PaymentRow>
    );
  }

  return (
    <>
      <h1 className="tn-title">Payments</h1>
      <p className={styles.flash} role="status">{flash}</p>
      <RatesNotice />
      <section className={styles.panel}>
        {!props.seeAll ? <p><b>Add each deposit, instalment and balance</b> as its own payment, in the currency the supplier charges.</p> : null}
        {props.seeAll ? (
          <>
            <p><b>Add quotes, invoices or receipts.</b> Upload PDFs or photos, up to 10 at once, or take a photo. We fill in the payments for you to check.</p>
            <div className={styles.buttons}>
              {unlocked ? (
                <>
                  <Button size="sm" onClick={() => { setSource("files"); setScanning("scan"); }}>Upload invoices</Button>
                  <Button size="sm" variant="secondary" onClick={() => { setSource("camera"); setScanning("scan"); }}>Take a photo</Button>
                  <Button size="sm" variant="secondary" onClick={() => setScanning("contract")}>Check a contract</Button>
                </>
              ) : (
                <>
                  <LockedLink weddingId={props.weddingId} feature="scan" label="Upload invoices" size="sm" preview={props.preview} />
                  <LockedLink weddingId={props.weddingId} feature="scan" label="Take a photo" size="sm" preview={props.preview} />
                  <LockedLink weddingId={props.weddingId} feature="contract" label="Check a contract" size="sm" preview={props.preview} />
                </>
              )}
            </div>
          </>
        ) : null}
        <Button onClick={() => setEditing("new")} block variant={props.seeAll ? "secondary" : "primary"}>Add a payment by hand</Button>
      </section>

      {protections.length ? (
        <section aria-labelledby="sup-h">
          <h2 id="sup-h" className="tn-heading">Your suppliers</h2>
          <SupplierList suppliers={protections} home={home} base={`/w/${props.weddingId}`} />
        </section>
      ) : null}

      {cash && cash.totals.length ? (
        <Link href={unlocked ? `/w/${props.weddingId}/cash` : unlockHref(props.weddingId, "cash", props.preview)} className={styles.cashLink}
          aria-label={unlocked ? undefined : "Cash for the day: comes with the full app"}>
          {unlocked ? null : <Icon name="lock" />}
          <span><b>Cash for the day</b><span>{cash.totals.map((t) => formatMinor(t.minor, t.currency)).join(" + ")} in {cash.days.reduce((a, d) => a + d.envelopes.length, 0)} envelopes</span></span>
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}

      {payments.length ? (
        <div className={`tn-field ${styles.search}`} role="search">
          <label className="tn-field-label" htmlFor="pay-search">Find a payment</label>
          <input id="pay-search" type="search" className="tn-input" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Invoice number, supplier or payment" autoComplete="off" aria-describedby="pay-search-count" />
          <span id="pay-search-count" className="tn-small tn-muted" aria-live="polite">
            {searching ? `${found.length} ${found.length === 1 ? "payment matches" : "payments match"}.` : ""}
          </span>
        </div>
      ) : null}

      <section aria-labelledby="up-h">
        <h2 id="up-h" className="tn-heading">Coming up</h2>
        {upcoming.length ? upcoming.map(row) : <p className={styles.empty}>{searching ? "No payments to come match your search." : "Nothing to pay yet. Add your next deposit or balance."}</p>}
        {upcoming.some((p) => p.due_on) && !isExample(props.weddingId) ? (
          <a href={`/w/${props.weddingId}/calendar/payments`} className={styles.calLink} download>Add every due date to your calendar (Apple or Outlook)</a>
        ) : null}
      </section>

      {planned.length ? (
        <section aria-labelledby="plan-h">
          <h2 id="plan-h" className="tn-heading">Planned from your starter budget</h2>
          <p className="tn-small tn-muted">Estimates to help you plan, not quotes. They don&rsquo;t count as committed until you replace them with a real figure.</p>
          {planned.map(row)}
        </section>
      ) : null}

      <section aria-labelledby="paid-h">
        <h2 id="paid-h" className="tn-heading">Paid</h2>
        {paid.length ? paid.map(row) : <p className={styles.empty}>{searching ? "No paid payments match your search." : "Payments you mark as paid appear here, locked at the rate you paid."}</p>}
      </section>

      <PaymentSheet {...props} book={book} payment={editing} onClose={() => setEditing(null)} onDone={done} />
      {scanning ? (
        <ScanSheet open mode={scanning} weddingId={props.weddingId} destination={props.destination} today={today} source={source}
          wedding={{ names: props.names ?? null, people: people.filter((m) => m.role !== "planner").map((m) => m.name), destination: props.destination, weddingDate: props.weddingDate }}
          suppliers={suppliers} onClose={() => setScanning(null)} onDone={() => { setScanning(null); router.refresh(); }} />
      ) : null}
      <PaySafelySheet
        input={safely ? {
          payment: safely, home, destination: props.destination, supplierName: supplierOf(safely)?.name ?? null,
          itemHome: protectionOf(safely)?.committed ?? homeValue(safely, home, book, today),
          contractGaps: (() => { const pr = protectionOf(safely); return pr && pr.level === 1 && pr.contract && !pr.inPlace ? contractGaps(pr.contract) : null; })(),
        } : null}
        language={(safely && supplierOf(safely)?.language) || languageFor(props.destination)}
        contactName={(safely && (supplierOf(safely)?.contact_name ?? null)) || null}
        converted={safely && safely.currency !== home ? (() => { const v = homeValue(safely, home, book, today); return v === null ? null : `About ${formatMinor(v, home, { whole: true })} today`; })() : null}
        onClose={() => setSafely(null)}
        onPaid={() => { const p = safely; setSafely(null); setPaying(p); }}
      />
      <PaidSheet weddingHome={home} book={book} payment={paying} today={today} example={isExample(props.weddingId)} onClose={() => setPaying(null)} onDone={done} />
    </>
  );
}
