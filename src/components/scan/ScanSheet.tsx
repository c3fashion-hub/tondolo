"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import { parseAmountToMinor } from "@/lib/money.ts";
import { contractRow, readError, weddingMismatch, type ContractResult, type ScanResult, type WeddingFacts } from "@/lib/reading.ts";
import { MAX_FILES, discardDocument, readAll, type Mode, type ReadFail, type ReadOk, type Stage } from "@/lib/scan-client.ts";
import { ScanReview, type ScanSave } from "./ScanReview";
import { ContractReview, type ContractSave } from "./ContractReview";
import styles from "./scan.module.css";
import { isExample } from "@/lib/example/mode.ts";
import { QUINTA_CONTRACT, QUINTA_INVOICE } from "@/lib/example/scans.ts";
import { shiftDates, shiftFor } from "@/lib/example/shift.ts";

export const PRIVACY_NOTE = "Your documents are stored privately for your wedding, read only to suggest payments, never used to train any AI, and deleted with your wedding.";

type Props = {
  open: boolean; mode: Mode; weddingId: string; destination: string | null; today: string;
  suppliers: { id: string; name: string }[]; supplierName?: string | null;
  initial?: ReadOk[];        // the local preview starts at the review with example results
  wedding?: Omit<WeddingFacts, "suppliers">; // to check each document is for this wedding
  source?: "camera" | "files"; // which button opened the sheet: a photo, or files to upload
  onClose: () => void; onDone: () => void;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Scan or upload up to 10 quotes, invoices or receipts (or check one contract), then check each
// before saving. While reading, each document shows where it's up to and how long it's taken.
export function ScanSheet(props: Props) {
  const { mode, weddingId, today } = props;
  const inputId = useId();
  const cameraId = useId();
  const [stages, setStages] = useState<(Stage | null)[]>([]);
  const [started, setStarted] = useState(0);
  const [since, setSince] = useState<number[]>([]);
  const [now, setNow] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const demo = !!props.initial || isExample(weddingId); // nothing is uploaded, read or saved
  const [step, setStep] = useState<"pick" | "reading" | "review" | "done">(props.initial ? "review" : "pick");
  const [names, setNames] = useState<string[]>([]);
  const [results, setResults] = useState<(ReadOk | ReadFail | null)[]>(props.initial ?? []);
  const [index, setIndex] = useState(0);
  const [added, setAdded] = useState(0);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!props.open || demo) return;
    supabaseBrowser().rpc("document_reads_left", { w: weddingId }).then((res: { data: unknown }) => setLeft(typeof res.data === "number" ? res.data : null));
  }, [props.open, weddingId, demo]);

  // A second's tick while reading, for the time shown next to each document.
  useEffect(() => {
    if (step !== "reading") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);
  // Closing the sheet mid-read cancels what's still being read.
  useEffect(() => () => abort.current?.abort(), []);

  const ok = results.filter((r): r is ReadOk => !!r && r.ok && (r.result as { readable: boolean }).readable);
  const failed = results.filter((r): r is ReadFail | ReadOk => !!r && (!r.ok || !(r.result as { readable: boolean }).readable));

  async function start(files: File[]) {
    if (!files.length) return;
    const chosen = files.slice(0, mode === "contract" ? 1 : MAX_FILES);
    setNames(chosen.map((f) => f.name));
    setResults(chosen.map(() => null));
    setStages(chosen.map(() => null));
    setStarted(Date.now()); setNow(Date.now());
    setStep("reading");
    if (demo) {
      // The example wedding: pretend to read, with the example documents' results.
      await new Promise((r) => setTimeout(r, 800));
      setResults(chosen.map((f, i) => ({ ok: true as const, documentId: `example-${Date.now()}-${i}`, fileName: f.name, mode,
        result: shiftDates(mode === "contract" ? QUINTA_CONTRACT : QUINTA_INVOICE, shiftFor(today)), readsLeft: null })));
      setStep("review");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    await readAll(weddingId, chosen, mode, (i, r) => {
      setResults((rs) => rs.map((x, j) => (j === i ? r : x)));
      if (r.ok && r.readsLeft !== null) setLeft(r.readsLeft);
    }, (i, s) => {
      setStages((ss) => ss.map((x, j) => (j === i ? s : x)));
      if (s === "reading") setSince((t) => { const n = [...t]; n[i] = Date.now(); return n; });
    }, controller.signal);
    abort.current = null;
    setStep("review");
  }

  function cancelReading() {
    abort.current?.abort();
  }

  function next() {
    if (index + 1 < ok.length) setIndex(index + 1); else setStep("done");
  }

  async function skip() {
    const r = ok[index];
    if (r && !demo) await discardDocument(r.documentId);
    next();
  }

  async function confirmDocument(documentId: string, supplierId: string | null, kind: string) {
    const supabase = supabaseBrowser();
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("documents").update({ supplier_id: supplierId, kind, confirmed_by: user?.id ?? null, confirmed_at: new Date().toISOString() }).eq("id", documentId);
  }

  async function ensureSupplier(name: string): Promise<string | null> {
    if (!name) return null;
    const { data } = await supabaseBrowser().rpc("ensure_supplier", { p_wedding: weddingId, p_name: name });
    return (data as string | null) ?? null;
  }

  async function saveScan(item: ReadOk, s: ScanSave): Promise<string | null> {
    if (demo) { setAdded((a) => a + s.drafts.length); next(); return null; }
    const supabase = supabaseBrowser();
    const supplierId = await ensureSupplier(s.supplierName);
    if (supplierId) {
      // Fill in details the supplier record doesn't have yet; never overwrite what the couple typed.
      for (const [field, value] of [["legal_name", s.supplier.legal_name], ["email", s.supplier.email], ["phone", s.supplier.phone]] as const) {
        if (value) await supabase.from("suppliers").update({ [field]: value }).eq("id", supplierId).is(field, null);
      }
    }
    const rows = s.drafts.map((d) => ({
      invoice_number: s.invoiceNumber || null,
      wedding_id: weddingId,
      title: s.supplierName ? `${s.supplierName} – ${d.label.trim()}` : cap(d.label.trim()),
      amount_minor: parseAmountToMinor(d.amount, s.currency)!,
      currency: s.currency,
      status: d.status,
      due_on: d.status === "due" ? d.due_on || null : null,
      paid_on: d.status === "paid" ? d.paid_on || today : null,
      supplier_id: supplierId, category: s.category, document_id: item.documentId,
      tax_included: s.tax.tax_included, tax_rate_bp: s.tax.tax_rate_bp,
    }));
    const { data: savedRows, error } = await supabase.from("payments").insert(rows).select("id");
    if (error || savedRows?.length !== rows.length) {
      return "We couldn't save these just now. Try again.";
    }
    await confirmDocument(item.documentId, supplierId, s.kind === "other" ? "other" : s.kind);
    setAdded((a) => a + rows.length);
    next();
    return null;
  }

  async function saveContract(item: ReadOk, s: ContractSave): Promise<string | null> {
    if (demo) { setAdded(1); next(); return null; }
    const supplierId = await ensureSupplier(s.supplierName);
    if (!supplierId) return "We couldn't save the supplier. Try again.";
    const { error } = await supabaseBrowser().from("contract_checks").insert({ wedding_id: weddingId, supplier_id: supplierId, document_id: item.documentId, ...contractRow(s.result) });
    if (error) return "We couldn't save the check just now. Try again.";
    await confirmDocument(item.documentId, supplierId, "contract");
    setAdded(1);
    next();
    return null;
  }

  const title = step === "review" ? (mode === "contract" ? "Check the contract" : "Check what we found")
    : mode === "contract" ? "Check a contract" : "Scan documents";
  const current = ok[index];
  const mismatch = current && mode === "scan" && props.wedding
    ? weddingMismatch((current.result as ScanResult).billed_to, { ...props.wedding, suppliers: props.suppliers.map((s) => s.name) })
    : null;
  const read = results.filter(Boolean).length;
  const secs = (ms: number) => Math.max(0, Math.round(ms / 1000));

  return (
    <Sheet open={props.open} title={title} closeLabel={step === "review" ? "Cancel" : "Close"} onClose={step === "done" ? props.onDone : props.onClose}>
      {step === "pick" ? (
        <div className="tn-stack">
          <p>{mode === "contract"
            ? "Upload the contract as a PDF or photos of each page. We check it against the Protection Kit's three must-haves and seven recommended clauses."
            : "Upload PDFs or photos of quotes, invoices or receipts, up to 10 at once, or take a photo. We fill in the payments for you to check."}</p>
          <input id={inputId} type="file" className={`visually-hidden ${styles.pickInput}`} accept="image/*,application/pdf" multiple={mode !== "contract"}
            onChange={(e) => start(Array.from(e.target.files ?? []))} />
          {mode === "scan" ? (
            <input id={cameraId} type="file" className={`visually-hidden ${styles.pickInput}`} accept="image/*" capture="environment"
              onChange={(e) => start(Array.from(e.target.files ?? []))} />
          ) : null}
          {mode === "scan" && props.source === "camera" ? (
            <>
              <label htmlFor={cameraId} className={`tn-btn tn-btn-primary tn-btn-md tn-btn-block ${styles.pickLabel}`}>Take a photo</label>
              <label htmlFor={inputId} className={`tn-btn tn-btn-secondary tn-btn-md tn-btn-block ${styles.pickLabel}`}>Upload files instead</label>
            </>
          ) : (
            <>
              <label htmlFor={inputId} className={`tn-btn tn-btn-primary tn-btn-md tn-btn-block ${styles.pickLabel}`}>
                {mode === "contract" ? "Choose the contract" : "Upload files (PDF or photos)"}
              </label>
              {mode === "scan" ? <label htmlFor={cameraId} className={`tn-btn tn-btn-secondary tn-btn-md tn-btn-block ${styles.pickLabel}`}>Take a photo instead</label> : null}
            </>
          )}
          <p className="tn-small tn-muted">{PRIVACY_NOTE}</p>
          {left !== null ? <p className="tn-small tn-muted">{left === 0 ? "You've used the scans included so far. You can still add payments by hand." : `${left} ${left === 1 ? "document" : "documents"} left to read on your plan. Cancelled or failed reads don't count.`}</p> : null}
        </div>
      ) : null}

      {step === "reading" ? (
        <div className="tn-stack">
          <p aria-live="polite">{read < names.length
            ? `Reading ${names.length === 1 ? "your document" : `${names.length} documents, three at a time`}. Each usually takes under a minute.`
            : "All read."}</p>
          <div className={styles.bar} role="progressbar" aria-label="Documents read" aria-valuemin={0} aria-valuemax={names.length} aria-valuenow={read}
            aria-valuetext={`${read} of ${names.length} read`}>
            <div className={styles.barFill} style={{ width: `${names.length ? Math.max(4, Math.round((read * 100) / names.length)) : 0}%` }} />
          </div>
          <p className="tn-small tn-muted">{read} of {names.length} read · {secs(now - started)}s so far</p>
          <ul className={styles.progress}>
            {names.map((n, i) => {
              const r = results[i];
              const st = stages[i];
              const status = r ? (r.ok ? "Ready to check" : readError(r.error))
                : st === "reading" ? `Reading… ${secs(now - (since[i] ?? now))}s`
                  : st === "uploading" ? "Uploading…" : "Waiting its turn";
              return <li key={`${n}-${i}`}><b>{n}</b><span>{status}</span></li>;
            })}
          </ul>
          <Button variant="secondary" block onClick={cancelReading} disabled={read === names.length}>Cancel reading</Button>
          <p className="tn-small tn-muted">Anything already read stays ready to check. Cancelled documents don&rsquo;t count towards your scans.</p>
        </div>
      ) : null}

      {step === "review" && current ? (
        mode === "contract"
          ? <ContractReview key={current.documentId} fileName={current.fileName} result={current.result as ContractResult} supplierName={props.supplierName ?? null}
              suppliers={props.suppliers} onSave={(s) => saveContract(current, s)} onSkip={skip} />
          : <ScanReview key={current.documentId} fileName={current.fileName} result={current.result as ScanResult} destination={props.destination} today={today} mismatch={mismatch}
              position={ok.length > 1 ? `${index + 1} of ${ok.length}` : undefined} onSave={(s) => saveScan(current, s)} onSkip={skip} />
      ) : null}

      {(step === "review" && !current) || step === "done" ? (
        <div className="tn-stack" aria-live="polite">
          {added ? <p><b>{mode === "contract" ? "Contract check saved." : `Added ${added} ${added === 1 ? "payment" : "payments"}.`}</b></p> : null}
          {failed.length ? (
            <ul className={styles.progress}>
              {failed.map((r) => (
                <li key={r.fileName}><b>{r.fileName}</b><span>{r.ok ? (r.result as { problem: string | null }).problem ?? readError("unreadable") : readError(r.error)}</span></li>
              ))}
            </ul>
          ) : null}
          {!added && !failed.length ? <p>Nothing was added.</p> : null}
          <Button block onClick={props.onDone}>Done</Button>
        </div>
      ) : null}
    </Sheet>
  );
}
