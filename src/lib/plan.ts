// Free core, paid edge (Mags, 4 November 2026). Planning is free; one purchase per wedding unlocks
// the paid edge. The database enforces it (public.wedding_paid); the app shows each locked feature
// with a small lock that opens the upgrade screen, saying which feature was tapped.

export const FEATURES = {
  contract: "Contract checks",
  kit: "The Protection Kit",
  pay_safely: "Pay this safely",
  cash: "Your cash plan for the day",
  scan: "Scanning quotes and invoices",
  voice: "Voice notes",
  briefing: "The weekly briefing",
  currency: "What a currency move would cost",
  sharing: "Sharing with up to 5 people",
} as const;
export type Feature = keyof typeof FEATURES;

export const isFeature = (f: unknown): f is Feature => typeof f === "string" && Object.hasOwn(FEATURES, f);

// Where a locked feature leads: the wedding's upgrade screen, or the preview's.
export const unlockHref = (weddingId: string, feature: Feature, preview = false) =>
  preview ? `/dev/money?screen=unlock&feature=${feature}` : `/w/${weddingId}/unlock?feature=${feature}`;

// The two lists on the upgrade screen.
export const FREE_FOR_EVERYONE = [
  "Unlimited suppliers, payments and deadlines",
  "Your budget and reminders",
  "Your money health score",
  "Payments in any currency, at today's rate, locked at the rate on the day you pay",
  "You and your partner, both signed in",
];
export const FULL_APP_ADDS: Feature[] = ["contract", "kit", "cash", "scan", "voice", "currency", "sharing"];
export const FULL_APP_LABEL: Partial<Record<Feature, string>> = {
  kit: "The Protection Kit and Pay this safely",
  voice: "Voice notes and the weekly briefing",
  sharing: "Sharing with up to 5 people, including a planner",
};

export type Plan = "free" | "founding" | "full";
export const PLAN_LABEL: Record<Plan, string> = {
  free: "Free",
  founding: "Full app (founding price)",
  full: "Full app (full price)",
};
