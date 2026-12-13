import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PREVIEW_PORT } from "../../playwright.config.ts";

// Free core, paid edge: on a free wedding the paid features stay visible with a lock, and tapping one
// opens the upgrade screen naming it. (The database refuses the features themselves: plan_test.sql.)
test.use({ baseURL: `http://localhost:${PREVIEW_PORT}` });
const axe = (page: Page) => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
const locked = (page: Page, name: string) => page.getByRole("link", { name: `${name}: comes with the full app` });

test("a free wedding adds payments freely, with scanning, contract checks, Pay this safely and the cash plan locked", async ({ page }) => {
  await page.goto("/dev/money?free=1");
  await expect(page.getByRole("button", { name: "Add a payment by hand" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Upload invoices" })).toHaveCount(0);
  await expect(locked(page, "Check a contract")).toBeVisible();
  await expect(locked(page, "Pay this safely").first()).toBeVisible();
  await expect(locked(page, "Cash for the day")).toHaveAttribute("href", "/dev/money?screen=unlock&feature=cash");
  await expect(page.getByText(/free start/i)).toHaveCount(0);
  expect((await axe(page)).violations).toEqual([]);
  await expect(locked(page, "Take a photo")).toBeVisible();
  await locked(page, "Upload invoices").click();
  await expect(page.getByText("Scanning quotes and invoices: part of the full app.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Unlock the parts other planning apps skip" })).toBeVisible();
});

test("a paid wedding has no locks", async ({ page }) => {
  await page.goto("/dev/money");
  await expect(page.getByRole("button", { name: "Upload invoices" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay this safely/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /comes with the full app/ })).toHaveCount(0);
});

test("a supplier on a free wedding: the health level shows, the Kit and contract check are locked", async ({ page }) => {
  await page.goto("/dev/money?screen=supplier&id=s-quinta&free=1");
  await expect(page.getByRole("heading", { name: "What this booking needs" })).toBeVisible();
  await expect(locked(page, "Check the contract")).toBeVisible();
  await expect(locked(page, "Download the claim pack (PDF)")).toHaveAttribute("href", "/dev/money?screen=unlock&feature=kit");
  await page.goto("/dev/money?screen=supplier&id=s-rita&free=1");
  await expect(locked(page, "Confirm the booking")).toBeVisible();
  expect((await axe(page)).violations).toEqual([]);
});

test("Budget on a free wedding shows today's value but locks what a currency move would cost", async ({ page }) => {
  await page.goto("/dev/money?screen=budget&free=1");
  await expect(page.getByRole("columnheader", { name: "Worth today" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "If it moves 5%" })).toHaveCount(0);
  await expect(locked(page, "What a currency move would cost")).toBeVisible();
  await page.goto("/dev/money?screen=budget");
  await expect(page.getByRole("columnheader", { name: "If it moves 5%" })).toBeVisible();
});

test("Overview and Notes on a free wedding: the briefing and note suggestions are locked, typed notes are free", async ({ page }) => {
  await page.goto("/dev/money?screen=overview&free=1");
  await expect(locked(page, "Play this week’s briefing")).toBeVisible();
  await expect(locked(page, "Ask a question")).toBeVisible();
  await expect(page.getByText(/A 5% rate move would add/)).toHaveCount(0);
  await page.goto("/dev/money?screen=notes&free=1");
  await expect(locked(page, "Suggest what to file")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save note" })).toBeVisible();
});

test("Settings on a free wedding: plan Free, no promise, and only a partner can be invited", async ({ page }) => {
  await page.goto("/dev/money?screen=settings&free=1");
  await expect(page.getByText("Free", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "See the full app" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Claim the Tondolo promise" })).toHaveCount(0);
  expect((await axe(page)).violations).toEqual([]);
});

test("Settings on a paid wedding: the plan and the promise, claimed in the couple's own words", async ({ page }) => {
  await page.goto("/dev/money?screen=settings");
  await expect(page.getByText("Full app (founding price)")).toBeVisible();
  await expect(page.getByText(/Open until Mon 26 July 2027\./)).toBeVisible();
  await page.getByRole("button", { name: "Claim the Tondolo promise" }).click();
  const sheet = page.getByRole("dialog", { name: "Claim the Tondolo promise" });
  await expect(sheet.getByText("If Tondolo hasn't saved you more than you paid for it, tell us within 30 days after your wedding and we'll refund you in full.")).toBeVisible();
  await sheet.getByRole("button", { name: "Send my claim" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("Tell us in a few words what happened.");
  await sheet.getByLabel("Tell us what happened").fill("We didn't save more than we paid.");
  await sheet.getByRole("button", { name: "Send my claim" }).click();
  await expect(sheet.getByRole("status")).toContainText("We’ve got your claim and will reply by email");
  expect((await axe(page)).violations).toEqual([]);
});

test("a wedding set up without an email: a note on every screen, and invites and paying wait for an email", async ({ page }) => {
  await page.goto("/dev/money?screen=settings&guest=1");
  const note = page.getByRole("complementary", { name: "Your wedding isn't kept yet" });
  await expect(note).toContainText("Your wedding is only on this phone.");
  await expect(note.getByRole("link", { name: "Add your email" })).toHaveAttribute("href", "/w/example/keep");
  await expect(page.getByRole("button", { name: "Invite someone" })).toHaveCount(0);
  await expect(page.getByText("Add your email first, then you can invite your partner.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0); // it would lose the wedding
  expect((await axe(page)).violations).toEqual([]);

  await page.goto("/dev/money?screen=unlock&guest=1");
  await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
  await expect(page.getByText("Add your email first, so your receipt and the full app are kept safe.")).toBeVisible();
  expect((await axe(page)).violations).toEqual([]);

  // The first-week checklist asks a guest for their email, not to invite their partner.
  await page.goto("/dev/money?screen=first&guest=1");
  await expect(page.getByRole("link", { name: "Add your email, so your wedding is kept" })).toHaveAttribute("href", "/w/example/keep");
  await expect(page.getByRole("link", { name: "Invite your partner to see it too" })).toHaveCount(0);
  expect((await axe(page)).violations).toEqual([]);

  await page.goto("/dev/money?screen=first");
  await expect(page.getByRole("link", { name: "Invite your partner to see it too" })).toBeVisible();

  // Adding an email: they can give their name too. Someone called "You" starts with an empty field.
  await page.goto("/dev/money?screen=keep&guest=1");
  await expect(page.getByLabel("Your name (optional)")).toHaveValue("");
  await expect(page.getByLabel("Your email")).toBeVisible();
  expect((await axe(page)).violations).toEqual([]);
});
