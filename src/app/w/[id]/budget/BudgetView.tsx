"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, LockedLink, StatusChip } from "@/components/ui";
import { RatesNotice } from "@/components/RatesNotice";
import { RateBook, type RateRow } from "@/lib/rates.ts";
import { formatMinor } from "@/lib/money.ts";
import { CATEGORIES } from "@/lib/categories.ts";
import { budgetOverall, budgetSummary, contributions, exposure, feesLost, type BudgetGroup, type Payment } from "@/lib/payments.ts";
import type { PersonOption } from "@/lib/money-data.ts";
import { BudgetSheet } from "./BudgetSheet";
import styles from "./budget.module.css";

type Props = {
  weddingId: string; home: string; names: string | null; totalBudget: number | null; payments: Payment[]; budgets: { category: string; amount_minor: number }[];
  people: PersonOption[]; rates: RateRow[]; today: string; unlocked: boolean; preview?: boolean;
};

function Meter({ value, max, over }: { value: number; max: number; over: boolean }) {
  const pct = max > 0 ? Math.min(100, Math.round((value * 100) / max)) : value > 0 ? 100 : 0;
  return <div className={styles.meter} aria-hidden="true"><div className={over ? styles.over : undefined} style={{ width: `${pct}%` }} /></div>;
}

export function BudgetView({ weddingId, home, names, totalBudget, payments, budgets, people, rates, today, unlocked, preview }: Props) {
  const router = useRouter();
  const book = useMemo(() => new RateBook(rates), [rates]);
  const [sheet, setSheet] = useState<BudgetGroup | "new" | null>(null);
  const money = (m: number) => formatMinor(m, home, { whole: true });

  const s = budgetSummary(payments, budgets, home, book, today, CATEGORIES);
  const ex = exposure(payments, home, book, today);
  const lost = feesLost(payments, home, book);
  const contrib = contributions(payments, [
    { id: null, name: names || "The couple", currency: null },
    ...people.filter((m) => m.role === "family" || m.role === "planner").map((m) => ({ id: m.id, name: m.name, currency: m.payer_currency })),
  ], home, book, today);
  const o = budgetOverall(totalBudget, s.budget, s.committed);
  const overall = o.budget > 0 && o.remaining < 0;

  return (
    <>
      <h1 className="tn-title">Budget</h1>

      <section className={styles.headline} aria-labelledby="total-h">
        <h2 id="total-h" className="visually-hidden">Your budget</h2>
        {o.budget ? (
          <>
            <dl className={styles.figures}>
              <div><dt>Budget</dt><dd className="tn-figure">{money(o.budget)}</dd></div>
              <div><dt>Committed</dt><dd className="tn-figure">{money(s.committed)}</dd></div>
              <div><dt>{overall ? "Over budget" : "Remaining"}</dt><dd className={`tn-figure${overall ? ` ${styles.overText}` : ""}`}>{money(Math.abs(o.remaining))}</dd></div>
            </dl>
            <Meter value={s.committed} max={o.budget} over={overall} />
            <p>
              {money(s.committed)} committed of your {money(o.budget)} budget{s.planned ? `, plus ${money(s.planned)} planned` : ""}.
              {overall ? ` ${money(-o.remaining)} over budget.` : ` ${money(o.remaining)} remaining.`}
              {o.unallocated !== null && o.unallocated > 0 ? ` ${money(o.unallocated)} of it isn't in a budget line yet.` : ""}
              {o.unallocated !== null && o.unallocated < 0 ? ` Your budget lines add up to ${money(s.budget)}, ${money(-o.unallocated)} more than your total.` : ""}
            </p>
          </>
        ) : (
          <>
            <div className={styles.figure}><b className="tn-figure">{money(s.committed)}</b><span>committed</span></div>
            <p>{s.planned ? `Plus ${money(s.planned)} planned. ` : ""}Add your total budget in Settings, or a budget for each line below, to see what&rsquo;s remaining.</p>
          </>
        )}
      </section>

      <section aria-labelledby="groups-h">
        <h2 id="groups-h" className="visually-hidden">Budget by part of the day</h2>
        {s.groups.length === 0 ? <p className="tn-muted">No budget yet. Add a line for each part of the day.</p> : null}
        {s.groups.map((g) => {
          const over = g.budget > 0 && g.committed > g.budget;
          const onlyPlanned = g.committed === 0 && g.planned > 0;
          return (
            <button key={g.name} type="button" className={styles.group} onClick={() => setSheet(g)} aria-label={`${g.name}: change budget`}>
              <span className={styles.groupTop}>
                <b>{g.name}</b>
                {onlyPlanned ? <StatusChip tone="estimate">Planned</StatusChip>
                  : over ? <span className={styles.overText}>{money(g.committed - g.budget)} over</span>
                  : g.budget ? <span className="tn-small tn-muted">{money(g.budget - g.committed)} left</span> : null}
              </span>
              <Meter value={g.committed} max={g.budget} over={over} />
              <span className="tn-small tn-muted">
                {money(g.committed)} committed{g.budget ? ` of ${money(g.budget)}` : ""}{g.planned ? ` · ${money(g.planned)} planned` : ""}
              </span>
            </button>
          );
        })}
      </section>
      <Button variant="secondary" block onClick={() => setSheet("new")}>Add a budget line</Button>

      <section aria-labelledby="fx-h" className="tn-stack">
        <h2 id="fx-h" className="tn-heading">Currency exposure</h2>
        {ex.rows.length ? (
          <>
            <p className="tn-small tn-muted">What you still owe abroad, worth today in {home}{unlocked ? ", and what a 5% move against you would add" : ""}.</p>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th scope="col">Currency</th><th scope="col">Still owed</th><th scope="col">Worth today</th>{unlocked ? <th scope="col">If it moves 5%</th> : null}</tr></thead>
                <tbody>
                  {ex.rows.map((r) => (
                    <tr key={r.currency}><th scope="row">{r.currency}</th><td>{formatMinor(r.owed, r.currency, { whole: true })}</td><td>{money(r.worth)}</td>{unlocked ? <td>+{money(r.swing)}</td> : null}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {unlocked
              ? <p className="tn-small">A 5% move against you on everything still owed would add <b>{money(ex.swing)}</b>.</p>
              : <LockedLink weddingId={weddingId} feature="currency" size="sm" preview={preview} />}
            <RatesNotice compact />
          </>
        ) : <p className="tn-small tn-muted">You don&rsquo;t owe anything in another currency right now.</p>}
      </section>

      <section aria-labelledby="fees-h" className="tn-stack">
        <h2 id="fees-h" className="tn-heading">Money lost to fees and rates</h2>
        <p className="tn-small">
          {lost > 0
            ? <>You&rsquo;ve lost <b>{money(lost)}</b> to fees and exchange rates, compared with the mid-market rate on each day you paid.</>
            : "Nothing so far. Add the amount from your bank or card statement when you mark a payment as paid, and we'll show what fees and rates cost you."}
        </p>
      </section>

      {contrib.length ? (
        <section aria-labelledby="who-h" className="tn-stack">
          <h2 id="who-h" className="tn-heading">Who&rsquo;s paying for what&rsquo;s committed</h2>
          <p className="tn-small tn-muted">How the {money(s.committed)} committed so far is split between the people paying.</p>
          <ul className={styles.who}>
            {contrib.map((c) => (
              <li key={c.id ?? "couple"}>
                <span>{c.name}</span>
                <span className={styles.amount}>{money(c.committed)}{c.inOwn !== null && c.currency ? <small>about {formatMinor(c.inOwn, c.currency, { whole: true })}</small> : null}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <BudgetSheet weddingId={weddingId} home={home} target={sheet} budgets={budgets} onClose={() => setSheet(null)} onDone={() => { setSheet(null); router.refresh(); }} />
    </>
  );
}
