"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Button, Icon, buttonClass } from "@/components/ui";
import { Mark, Wordmark } from "@/components/ui/Logo";
import { supabaseBrowser } from "@/lib/supabase/client.ts";
import { FOUNDING_PLACES, PRICE_CURRENCIES, PROMISE_WORDS, TEST_MODE, checkoutError, priceText, type PriceCurrency, type PriceTier } from "@/lib/billing.ts";
import { FEATURES, FREE_FOR_EVERYONE, FULL_APP_ADDS, FULL_APP_LABEL, type Feature } from "@/lib/plan.ts";
import { keepPath } from "@/lib/guest.ts";
import styles from "./unlock.module.css";

export type UnlockProps = {
  weddingId: string; owner: boolean; unlocked: boolean; currency: PriceCurrency; tier: PriceTier; placesLeft: number;
  feature: Feature | null; sessionId: string | null; cancelled: boolean; preview?: boolean; guest?: boolean;
};

const CURRENCY_LABEL: Record<PriceCurrency, string> = { GBP: "Pounds", USD: "Dollars", EUR: "Euros" };

async function call(body: Record<string, string>): Promise<{ data?: Record<string, unknown>; error?: string }> {
  const { data, error } = await supabaseBrowser().functions.invoke("checkout", { body });
  if (!error) return { data };
  if (error instanceof FunctionsHttpError) { try { return { error: (await error.context.json()).error ?? "busy" }; } catch { return { error: "busy" }; } }
  return { error: "network" };
}

// The upgrade screen: planning is free; one payment per wedding, through Stripe's secure checkout,
// unlocks the paid edge. The founding price holds for the first 200 couples. Coming back from
// Stripe, we wait for Stripe's webhook to confirm the payment on the server.
export function UnlockView(props: UnlockProps) {
  const { weddingId } = props;
  const router = useRouter();
  const [currency, setCurrency] = useState<PriceCurrency>(props.currency);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unlocked, setUnlocked] = useState(props.unlocked);
  const [checking, setChecking] = useState(!!props.sessionId && !props.unlocked);
  const back = props.preview ? "/dev/money?screen=overview" : `/w/${weddingId}`;

  useEffect(() => {
    if (!props.sessionId || props.unlocked || props.preview) return;
    let tries = 0, stop = false;
    const check = async () => {
      const r = await call({ action: "confirm", wedding_id: weddingId, session_id: props.sessionId! });
      if (stop) return;
      if (r.data?.unlocked) { setUnlocked(true); setChecking(false); router.refresh(); return; }
      if (++tries < 6 && !r.error) setTimeout(check, 2000);
      else { setChecking(false); setError(r.error ? checkoutError(r.error) : "We haven't heard from Stripe yet. If you paid, this page will update shortly. Refresh it in a minute."); }
    };
    check();
    return () => { stop = true; };
  }, [props.sessionId, props.unlocked, props.preview, weddingId, router]);

  async function pay() {
    setBusy(true); setError("");
    if (props.preview) { setBusy(false); setError("This is the preview: payment opens Stripe's secure page on the real app."); return; }
    const r = await call({ action: "start", wedding_id: weddingId, currency });
    if (r.data?.url) { window.location.href = String(r.data.url); return; }
    setBusy(false);
    setError(checkoutError(r.error));
  }

  if (unlocked) {
    return (
      <div className={styles.page}>
        <div className={styles.brand}><Mark size={40} /><Wordmark /></div>
        <h1 className={styles.title}>You have the full app</h1>
        <p className={styles.lead} role="status">Thank you. Contract checks, the Protection Kit, scanning, voice notes and sharing are open for everyone on your wedding. Stripe has emailed your receipt.</p>
        <Link href={back} className={buttonClass({ block: true })}>Back to your wedding</Link>
      </div>
    );
  }

  if (checking) {
    return (
      <div className={styles.page}>
        <div className={styles.brand}><Mark size={40} /><Wordmark /></div>
        <h1 className={styles.title}>Checking your payment</h1>
        <p className={styles.lead} role="status">One moment while we hear back from Stripe.</p>
      </div>
    );
  }

  const founding = props.tier === "founding";
  const price = priceText(currency, props.tier);
  return (
    <div className={styles.page}>
      <Link href={back} className={styles.notNow}>Not now</Link>
      <div className={styles.brand}><Mark size={40} /><Wordmark /></div>
      {props.feature ? (
        <p className={styles.tapped}><Icon name="lock" size={18} /><span><b>{FEATURES[props.feature]}</b>: part of the full app.</span></p>
      ) : null}
      <h1 className={styles.title}>Unlock the parts other planning apps skip</h1>
      <section className={styles.offer} aria-labelledby="offer-h">
        <h2 id="offer-h" className="visually-hidden">The price</h2>
        <p className={styles.priceLine}>
          {founding ? <s className={styles.was}><span className="visually-hidden">Usually </span>{priceText(currency, "full")}</s> : null}
          <b className={styles.price}>{price}</b>
        </p>
        <p className={styles.offerSub}>one-off, for your whole engagement</p>
        {founding ? (
          <p className={styles.offerNote}>
            Founding price for the first {FOUNDING_PLACES} couples. After that it&rsquo;s {priceText(currency, "full")}.{" "}
            <b>{props.placesLeft === 1 ? "1 founding place left." : `${props.placesLeft} founding places left.`}</b>
          </p>
        ) : null}
      </section>
      <fieldset className={styles.currencies}>
        <legend>Pay in</legend>
        {PRICE_CURRENCIES.map((c) => (
          <label key={c} className={styles.currency}>
            <input type="radio" name="currency" value={c} checked={currency === c} onChange={() => setCurrency(c)} />
            <span>{CURRENCY_LABEL[c]} ({priceText(c, props.tier)})</span>
          </label>
        ))}
      </fieldset>

      <section className={styles.lists} aria-labelledby="free-h">
        <h2 id="free-h" className={styles.listTitle}>What stays free</h2>
        <ul className={styles.ticks}>
          {FREE_FOR_EVERYONE.map((f) => <li key={f}><span aria-hidden="true">✓</span>{f}</li>)}
        </ul>
      </section>
      <section className={styles.lists} aria-labelledby="adds-h">
        <h2 id="adds-h" className={styles.listTitle}>What the full app adds</h2>
        <ul className={styles.ticks}>
          {FULL_APP_ADDS.map((f) => <li key={f} className={f === props.feature || (props.feature === "pay_safely" && f === "kit") || (props.feature === "briefing" && f === "voice") ? styles.chosen : undefined}>
            <span aria-hidden="true">+</span>{FULL_APP_LABEL[f] ?? FEATURES[f]}
          </li>)}
        </ul>
      </section>

      <section className={styles.promise} aria-labelledby="promise-h">
        <h2 id="promise-h" className={styles.listTitle}>The Tondolo promise</h2>
        <p>{PROMISE_WORDS}</p>
      </section>

      {TEST_MODE ? (
        <p className={styles.test}><b>Test mode.</b> No real money is taken. On Stripe&rsquo;s page, pay with card 4242 4242 4242 4242, any future date and any 3 digits.</p>
      ) : null}
      {props.cancelled ? <p className={styles.small} role="status">You didn&rsquo;t pay, and nothing has changed. You can pay whenever you&rsquo;re ready.</p> : null}
      {error ? <p className="tn-field-error" role="alert">{error}</p> : null}
      <div className={styles.bottom}>
        {props.guest ? (
          <>
            <p className={styles.lead}>Add your email first, so your receipt and the full app are kept safe.</p>
            <Link href={keepPath(weddingId)} className={buttonClass({ block: true })}>Add your email</Link>
          </>
        ) : props.owner ? (
          <Button block onClick={pay} disabled={busy}>{busy ? "Opening secure checkout…" : `Pay ${price}`}</Button>
        ) : (
          <p className={styles.lead}>Only the person who set up this wedding can pay for it. Ask them to open this page.</p>
        )}
        <span className={styles.small}>One payment per wedding, tax included. No subscription. Card, Apple Pay or Google Pay, with secure checkout by Stripe.</span>
      </div>
      <p className={styles.notice}><b>Please check your information.</b> Tondolo reads documents, converts currencies and suggests actions automatically, and technology can get things wrong. Always check amounts, dates and details against your contracts, invoices and bank statements. <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link></p>
    </div>
  );
}
