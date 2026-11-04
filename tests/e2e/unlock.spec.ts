import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PREVIEW_PORT } from "../../playwright.config.ts";

test.use({ baseURL: `http://localhost:${PREVIEW_PORT}` });
const axe = (page: Page) => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
const PROMISE = "If Tondolo hasn't saved you more than you paid for it, tell us within 30 days after your wedding and we'll refund you in full.";

test("the upgrade screen: founding price, places left, what's free, what's added, the promise", async ({ page }) => {
  await page.goto("/dev/money?screen=unlock");
  await expect(page.getByRole("heading", { name: "Unlock the parts other planning apps skip" })).toBeVisible();
  await expect(page.locator("s")).toHaveText("Usually £49");
  await expect(page.getByText("one-off, for your whole engagement")).toBeVisible();
  await expect(page.getByText("Founding price for the first 200 couples. After that it’s £49.")).toBeVisible();
  await expect(page.getByText("137 founding places left.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What stays free" })).toBeVisible();
  await expect(page.getByText("Unlimited suppliers, payments and deadlines")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What the full app adds" })).toBeVisible();
  await expect(page.getByText("Sharing with up to 5 people, including a planner")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The Tondolo promise" })).toBeVisible();
  await expect(page.getByText(PROMISE, { exact: true })).toBeVisible();
  await expect(page.getByText(/Please check your information\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay £29" })).toBeVisible();
  await expect(page.getByText(/Test mode\. No real money is taken/)).toBeVisible();
  await page.getByRole("radio", { name: "Euros (€35)" }).check();
  await expect(page.getByRole("button", { name: "Pay €35" })).toBeVisible();
  await expect(page.getByText("Founding price for the first 200 couples. After that it’s €55.")).toBeVisible();
  await page.getByRole("radio", { name: /Dollars/ }).check();
  await expect(page.getByRole("button", { name: /Pay US\$39/ })).toBeVisible();
  expect((await axe(page)).violations).toEqual([]);
});

test("the upgrade screen names the feature that was tapped", async ({ page }) => {
  await page.goto("/dev/money?screen=unlock&feature=cash");
  await expect(page.getByText("Your cash plan for the day: part of the full app.")).toBeVisible();
});

test("after the 200 founding places, the full price, with nothing crossed out", async ({ page }) => {
  await page.goto("/dev/money?screen=unlock&price=full");
  await expect(page.getByRole("button", { name: "Pay £49" })).toBeVisible();
  await expect(page.locator("s")).toHaveCount(0);
  await expect(page.getByText(/founding places left/)).toHaveCount(0);
  await expect(page.getByText(PROMISE, { exact: true })).toBeVisible();
});

test("the upgrade screen fits a 320px phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/dev/money?screen=unlock&feature=sharing");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
