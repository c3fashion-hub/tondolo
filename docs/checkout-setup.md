# Checkout setup (Stripe, test mode)

Tondolo is sold through Stripe Checkout with **Managed Payments**: Stripe is the merchant of record,
so it works out, collects and pays VAT and sales tax in every country. Planning is free; one
purchase per wedding unlocks the paid edge. Prices include tax: the founding price **£29, US$39,
€35** for the first 200 paid weddings (one count across all currencies), then **£49, US$59, €55**.
The database sets the price and holds a founding place while a checkout is open (`begin_purchase`);
only Stripe's signed webhook unlocks a wedding. Stripe stays in **test mode** until Mags says go
live; the `checkout` function refuses any live key.

## Already done
- `STRIPE_SECRET_KEY` (a `sk_test_` key) is in Supabase → Edge Functions → Secrets.
- The `checkout`, `stripe-webhook` and `claim-promise` functions are deployed. `claim-promise` emails
  Tondolo promise claims to `PROMISE_TO` (default help@tondolo.app) with the same Resend key as reminders.

## 1. The webhook (one-off, about two minutes)
The webhook is how Stripe tells Tondolo a payment went through, even if the buyer closes the page.
1. In the Stripe dashboard (test mode on), go to **Developers → Webhooks → Add endpoint**.
2. Endpoint URL: `https://znxpxkbmgcztswupnaez.supabase.co/functions/v1/stripe-webhook`
3. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`,
   `checkout.session.async_payment_failed` (a failed bank payment gives its founding place back).
4. Save, then copy the **signing secret** (starts `whsec_`).
5. In Supabase → Edge Functions → Secrets, add `STRIPE_WEBHOOK_SECRET` with that value. Never paste it in chat.

Until the webhook is set, the return page still unlocks the wedding (it checks the payment with
Stripe directly); the webhook covers anyone who closes the page early.

## 2. The name buyers see: Tondolo, never another business
In the user test (1 December 2026) the Stripe checkout page and tab said **"La Jet Fete"**, because
the Stripe account's public business name is La Jet Fête's. A buyer may think they're paying the
wrong company. The name comes from the Stripe account, not from Tondolo's code, so fix it in Stripe:
- Best: give Tondolo **its own Stripe account** (Stripe dashboard → account menu → **New account**),
  so its name, branding, payouts and Managed Payments set-up are separate from La Jet Fête's. Then put
  that account's `sk_test_` key in `STRIPE_SECRET_KEY` and make its webhook (step 1) again.
- Or, if one account must sell both: **Settings → Business → Public details**: set the public business
  name to `Tondolo` and the statement descriptor to `TONDOLO`, and under **Settings → Branding** set
  Tondolo's icon and colours. This changes the name for every La Jet Fête payment too.
Which to choose is Mags's decision. Check a test checkout afterwards: the page and tab should say Tondolo.

**Decided (13 December 2026): one shared account, named `Tondolo (a La Jet Fête company)`.** In the
Stripe dashboard, on the La Jet Fête account (test mode first):
1. **Settings → Business → Public details**: public business name `Tondolo (a La Jet Fête company)`.
   Shortened descriptor `TONDOLO`; statement descriptor `TONDOLO` (Stripe allows 22 characters).
2. **Settings → Branding**: Tondolo's icon, raspberry brand colour and accent.
3. Start a test checkout from the app's upgrade screen: the page and the browser tab should say
   Tondolo (a La Jet Fête company).
Because the account is shared, La Jet Fête's own payment pages will show this name too.

## 3. Try it
Open a wedding as its owner → Payments → **Unlock Tondolo** → Pay. On Stripe's page use card
`4242 4242 4242 4242`, any future date, any 3 digits, any postcode. You come back to "Tondolo is unlocked".

## Before going live (Mags decides)
- Mags says go live; then change `TEST_MODE` in `src/lib/billing.ts`, allow live keys in
  `supabase/functions/_shared/billing.ts` and the `checkout` function (`cs_live_` sessions), and
  add the live key and a live webhook.
- Check Stripe's Managed Payments terms for buyers (refunds) and the fee.
- The cancellation wording at checkout (no refunds) needs Mags's approved legal wording.
