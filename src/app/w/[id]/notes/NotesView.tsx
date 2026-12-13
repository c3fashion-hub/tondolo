"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Button, LockedLink, MicButton, StatusChip } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import { AI_NOTICE } from "@/lib/reading.ts";
import { formatShortDate } from "@/lib/dates.ts";
import {
  actionLabel, actionMinor, noteError, usualCurrency,
  type NoteAction, type NoteResult, type NoteRow, type ReminderRow,
} from "@/lib/notes.ts";
import { exampleNote } from "@/lib/example/notes.ts";
import { shiftDates, shiftFor } from "@/lib/example/shift.ts";
import type { Payment } from "@/lib/payments.ts";
import type { Supplier } from "@/lib/protection.ts";
import styles from "@/components/voice/voice.module.css";

export type NotesProps = {
  weddingId: string; home: string; today: string; unlocked: boolean;
  notes: NoteRow[]; reminders: ReminderRow[]; suppliers: Supplier[]; payments: Payment[];
  preview?: boolean;
};

// Notes: typed, or dictated with the phone keyboard's own microphone. We suggest what to file (a
// payment made or still to pay, a detail agreed with a supplier, a reminder); nothing is saved
// until the couple taps Save note, and "saved" is only said once every row is back from the
// database and on screen. Only the words are kept, never a recording. Private to the two partners.
const NOTE_COLUMNS = "id, words, kind, supplier_id, noted_on";
type Filed = { ok: true; note?: NoteRow; reminder?: ReminderRow } | { ok: false };
export function NotesView(props: NotesProps) {
  const { weddingId, today, preview } = props;
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  const [words, setWords] = useState("");
  const [micHint, setMicHint] = useState<"" | "phone" | "computer">("");
  const [result, setResult] = useState<NoteResult | null>(null);
  const [ticked, setTicked] = useState<boolean[]>([]);
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [notes, setNotes] = useState(props.notes);
  const [reminders, setReminders] = useState(props.reminders);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [pendingNote, setPendingNote] = useState<string | null>(null); // saved, with suggestions still to file
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(navigator.maxTouchPoints > 0), []);
  // Fresh rows from the server (after a refresh) replace what's on screen.
  useEffect(() => setNotes(props.notes), [props.notes]);
  useEffect(() => setReminders(props.reminders), [props.reminders]);
  const fallbackCurrency = usualCurrency(props.payments, props.home);
  const supplierName = (id: string | null) => props.suppliers.find((s) => s.id === id)?.name ?? null;
  const ctx = { suppliers: props.suppliers, payments: props.payments, today, fallbackCurrency };

  // Voice notes use the phone keyboard's own microphone (no speech service). On a computer there's
  // no keyboard microphone, so say how to dictate there, or to type.
  function speak() {
    box.current?.focus();
    setMicHint(navigator.maxTouchPoints > 0 ? "phone" : "computer");
  }

  async function suggest() {
    const text = words.trim();
    if (!text) { setError("Type or say your note first."); return; }
    setBusy("reading"); setError(""); setSaved(""); setResult(null);
    let r: NoteResult | null = null;
    if (preview) r = shiftDates(exampleNote(text), shiftFor(today)); // in step with the example's dates
    else {
      const { data, error: err } = await supabaseBrowser().functions.invoke("read-note", { body: { wedding_id: weddingId, words: text } });
      if (err) {
        let code = "network";
        if (err instanceof FunctionsHttpError) { try { code = (await err.context.json()).error ?? "busy"; } catch { code = "busy"; } }
        setError(noteError(code));
      } else r = data.result as NoteResult;
    }
    setBusy("");
    if (r) { setResult(r); setTicked(r.actions.map(() => true)); }
  }

  function reset(message: string) {
    setWords(""); setResult(null); setTicked([]); setMicHint(""); setSaved(message); setPendingNote(null);
  }

  function show(filed: { note?: NoteRow; reminder?: ReminderRow }[]) {
    const ns = filed.map((f) => f.note).filter((n): n is NoteRow => !!n);
    const rs = filed.map((f) => f.reminder).filter((r): r is ReminderRow => !!r);
    if (ns.length) setNotes((n) => [...ns, ...n.filter((x) => !ns.some((y) => y.id === x.id))]);
    if (rs.length) setReminders((r) => [...r.filter((x) => !rs.some((y) => y.id === x.id)), ...rs].sort((a, b) => a.due_on.localeCompare(b.due_on)));
  }

  async function save() {
    const text = words.trim();
    if (!text) { setError("Type or say your note first."); return; }
    const chosen = (result?.actions ?? []).filter((_, i) => ticked[i]);
    setBusy("saving"); setError(""); setSaved("");
    const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;

    if (preview) {
      const id = `n${Date.now()}`;
      const note: NoteRow = { id, words: text, kind: "note", supplier_id: result?.supplier_id ?? null, noted_on: today };
      show([{ note },
        ...chosen.filter((a) => a.type === "booking_detail").map((a, i) => ({ note: { id: `${id}-${i}`, words: a.text!, kind: "booking_detail" as const, supplier_id: a.supplier_id, noted_on: today } })),
        ...chosen.filter((a) => a.type === "reminder").map((a, i) => ({ reminder: { id: `${id}-r${i}`, text: a.text!, due_on: a.date!, done: false } }))]);
      setBusy(""); setJustSaved(id);
      reset(chosen.length ? `Saved. Your note is below, with ${things(chosen.length)} filed.` : "Saved. Your note is below.");
      return;
    }

    const supabase = supabaseBrowser();
    // The note itself first (unless it was saved on an earlier try), and only on screen once the
    // database has it. If it can't be saved, the words stay in the box to try again.
    let noteId = pendingNote;
    const filed: { note?: NoteRow; reminder?: ReminderRow }[] = [];
    if (!noteId) {
      const note = await supabase.from("notes").insert({ wedding_id: weddingId, words: text, kind: "note", supplier_id: result?.supplier_id ?? null })
        .select(NOTE_COLUMNS).single();
      if (note.error || !note.data) {
        setBusy("");
        setError("We couldn't save your note just now. It's still in the box: try again.");
        return;
      }
      noteId = note.data.id;
      filed.push({ note: note.data as NoteRow });
    }
    const failed: NoteAction[] = [];
    for (const a of chosen) {
      const r = await file(a, noteId!);
      if (r.ok) filed.push(r); else failed.push(a);
    }
    show(filed);
    setBusy("");
    setJustSaved(noteId);
    if (failed.length) {
      // Keep what couldn't be filed, ticked, so one tap tries again without saving the note twice.
      setPendingNote(noteId);
      setResult({ supplier_id: result?.supplier_id ?? null, actions: failed });
      setTicked(failed.map(() => true));
      setError(`Your note is saved, but we couldn't file ${failed.length === 1 ? "this" : "these"} yet: ${failed.map((a) => actionLabel(a, ctx)).join("; ")}. Try again, or add ${failed.length === 1 ? "it" : "them"} by hand.`);
    } else {
      const filedCount = chosen.length;
      reset(pendingNote ? `Saved. Everything is filed now.`
        : filedCount ? `Saved. Your note is below, with ${things(filedCount)} filed.` : "Saved. Your note is below.");
    }
    if (!preview) router.refresh(); // the preview and the example save nothing, so there's nothing to fetch
  }

  // Files one confirmed suggestion, as the signed-in person (row-level security applies). Each
  // write asks for its row back, so a write the database quietly skipped counts as not filed.
  async function file(a: NoteAction, noteId: string): Promise<Filed> {
    const supabase = supabaseBrowser();
    const supplierId = async () => {
      if (a.supplier_id) return a.supplier_id;
      if (!a.supplier_name) return null;
      const { data } = await supabase.rpc("ensure_supplier", { p_wedding: weddingId, p_name: a.supplier_name });
      return (data as string | null) ?? null;
    };
    if (a.type === "payment_paid" || a.type === "payment_due") {
      const m = actionMinor(a, fallbackCurrency);
      if (!m) return { ok: false };
      if (a.type === "payment_paid" && a.payment_id) {
        const { data, error } = await supabase.from("payments").update({ status: "paid", paid_on: a.date ?? today, ...(a.method ? { method: a.method } : {}) })
          .eq("id", a.payment_id).eq("status", "due").select("id");
        return !error && data?.length === 1 ? { ok: true } : { ok: false };
      }
      const paid = a.type === "payment_paid";
      const { data, error } = await supabase.from("payments").insert({
        wedding_id: weddingId, title: a.title ?? "Payment", category: a.category, amount_minor: m.minor, currency: m.currency,
        status: paid ? "paid" : "due", paid_on: paid ? a.date ?? today : null, due_on: paid ? null : a.date,
        method: paid ? a.method : null, supplier_id: await supplierId(), is_estimate: false, notes: "Added from a note",
      }).select("id").single();
      return !error && data ? { ok: true } : { ok: false };
    }
    if (a.type === "booking_detail") {
      const { data, error } = await supabase.from("notes").insert({ wedding_id: weddingId, words: a.text, kind: "booking_detail", supplier_id: await supplierId() })
        .select(NOTE_COLUMNS).single();
      return !error && data ? { ok: true, note: data as NoteRow } : { ok: false };
    }
    const { data, error } = await supabase.from("reminders").insert({ wedding_id: weddingId, text: a.text, due_on: a.date, note_id: noteId })
      .select("id, text, due_on, done").single();
    return !error && data ? { ok: true, reminder: data as ReminderRow } : { ok: false };
  }

  async function toggleReminder(r: ReminderRow) {
    const done = !r.done;
    setReminders((rs) => rs.map((x) => (x.id === r.id ? { ...x, done } : x)));
    if (preview) return;
    const { error } = await supabaseBrowser().from("reminders").update({ done, done_at: done ? new Date().toISOString() : null }).eq("id", r.id);
    if (error) { setReminders((rs) => rs.map((x) => (x.id === r.id ? { ...x, done: r.done } : x))); setError("We couldn't update that reminder. Try again."); }
  }

  async function remove(n: NoteRow) {
    if (!preview) {
      const { error } = await supabaseBrowser().from("notes").delete().eq("id", n.id);
      if (error) { setError("We couldn't delete that note. Try again."); return; }
    }
    setNotes((ns) => ns.filter((x) => x.id !== n.id));
    setConfirmDelete(null);
  }

  const open = reminders.filter((r) => !r.done);
  const done = reminders.filter((r) => r.done);

  return (
    <>
      <div className="tn-stack" style={{ gap: 6 }}>
        <h1 className="tn-title">Notes</h1>
        <p className="tn-muted" style={{ fontSize: 15 }}>Type it, or dictate it with your phone keyboard&rsquo;s microphone. We&rsquo;ll suggest the payments, times and reminders to file.</p>
      </div>

      <section className="tn-stack" aria-label="New note" style={{ gap: 10 }}>
        <div className={styles.micRow}>
          <MicButton onClick={speak} label={touch ? "Dictate a note" : "Type a note"} />
          <span className={styles.hint} aria-live="polite">{micHint === "phone" ? "Now tap the microphone on your keyboard and speak."
            : micHint === "computer" ? "On a computer, type your note, or use dictation: press the Fn key twice on a Mac, or Windows key + H on Windows."
              : touch ? "Uses your phone keyboard’s microphone. Tondolo doesn’t record anything." : "Tondolo doesn’t record audio. Type, or use your computer’s own dictation."}</span>
        </div>
        <div className="tn-field">
          <label className="tn-field-label" htmlFor="note-words">Your note</label>
          <textarea ref={box} id="note-words" className={`tn-input ${styles.box}`} maxLength={4000} value={words}
            placeholder="Paid the florist 500 euros in cash"
            onChange={(e) => { setWords(e.target.value); setSaved(""); if (result && !pendingNote) setResult(null); }}
            aria-describedby="note-hint" />
          <p id="note-hint" className={styles.hint}>We keep your words, never a recording. Only the two of you can see notes.</p>
        </div>
        {error ? <p className="tn-field-error" role="alert">{error}</p> : null}
        {saved ? <p className={styles.status} role="status">{saved}</p> : null}

        {result ? (
          <section className={styles.suggest} aria-labelledby="suggest-h">
            <h2 id="suggest-h" className={styles.suggestTitle}>{pendingNote ? "Still to file" : result.actions.length ? "We'll also do this" : "Nothing to file from this note"}</h2>
            {result.actions.map((a, i) => (
              <label key={i} className={styles.option}>
                <input type="checkbox" checked={ticked[i] ?? false} onChange={(e) => setTicked((t) => t.map((x, j) => (j === i ? e.target.checked : x)))} />
                <span>{actionLabel(a, ctx)}</span>
              </label>
            ))}
            <p className={styles.notice}>{AI_NOTICE}</p>
            <Button size="sm" onClick={save} disabled={busy !== "" || (!!pendingNote && !ticked.some(Boolean))}>{busy === "saving" ? "Saving…" : pendingNote ? "Try again" : "Save note"}</Button>
            {pendingNote ? <Button size="sm" variant="secondary" onClick={() => reset("Saved. Your note is below.")} disabled={busy !== ""}>I&rsquo;ll add them by hand</Button> : null}
          </section>
        ) : (
          <div className={styles.actions}>
            {props.unlocked
              ? <Button onClick={suggest} disabled={busy !== ""}>{busy === "reading" ? "Reading your note…" : "Suggest what to file"}</Button>
              : <LockedLink weddingId={weddingId} feature="voice" label="Suggest what to file" preview={props.preview} />}
            <Button variant={props.unlocked ? "secondary" : "primary"} onClick={save} disabled={busy !== ""}>{busy === "saving" ? "Saving…" : props.unlocked ? "Just save the note" : "Save note"}</Button>
          </div>
        )}
        {!props.unlocked ? <p className={styles.hint}>Typed notes are free. With the full app, we&rsquo;ll also suggest what to file from each note.</p> : null}
      </section>

      {open.length || done.length ? (
        <section className="tn-stack" aria-labelledby="rem-h" style={{ gap: 2 }}>
          <h2 id="rem-h" className="tn-heading">Reminders</h2>
          <ul className={styles.list}>
            {[...open, ...done].map((r) => (
              <li key={r.id} className={styles.item}>
                <label className={styles.reminder}>
                  <input type="checkbox" checked={r.done} onChange={() => toggleReminder(r)} />
                  <span className={r.done ? styles.done : undefined}>{r.text}<span>{r.done ? "Done" : `${r.due_on < today ? "Was due" : "Due"} ${formatShortDate(r.due_on)}`}</span></span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="tn-stack" aria-labelledby="notes-h" style={{ gap: 2 }}>
        <h2 id="notes-h" className="tn-heading">Your notes</h2>
        {notes.length ? (
          <ul className={styles.list}>
            {notes.map((n) => (
              <li key={n.id} className={styles.item}>
                {n.supplier_id || n.kind === "booking_detail" || n.id === justSaved ? (
                  <span className={styles.itemChips}>
                    {n.id === justSaved ? <StatusChip tone="paid">Saved</StatusChip> : null}
                    {n.kind === "booking_detail" ? <StatusChip tone="paid">Booking detail</StatusChip> : null}
                    {n.supplier_id ? <StatusChip>{supplierName(n.supplier_id)}</StatusChip> : null}
                  </span>
                ) : null}
                <p className={styles.itemWords}>{n.words}</p>
                <span className={styles.itemMeta}>
                  <span>{formatShortDate(n.noted_on)}</span>
                  {confirmDelete === n.id ? (
                    <span className={styles.actions}>
                      <Button variant="link" size="sm" onClick={() => setConfirmDelete(null)}>Keep</Button>
                      <Button variant="link" size="sm" onClick={() => remove(n)}>Delete note</Button>
                    </span>
                  ) : (
                    <Button variant="link" size="sm" onClick={() => setConfirmDelete(n.id)} aria-label={`Delete note from ${formatShortDate(n.noted_on)}`}>Delete</Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="tn-muted">No notes yet. Your first one will appear here.</p>}
      </section>
    </>
  );
}
