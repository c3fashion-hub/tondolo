import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The example wedding on the live build: no email, no sign-in, nothing saved (user test, 1 December 2026).
const axe = (page: Page) => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();

test("anyone can look around the example wedding without an email", async ({ page }) => {
  await page.goto("/save");
  await page.getByRole("link", { name: "Look around an example wedding" }).click();
  await expect(page).toHaveURL(/\/w\/example$/);
  await expect(page.getByText("You’re looking around an example wedding.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Needs your attention" })).toBeVisible();
  expect((await axe(page)).violations).toEqual([]);

  // Every tab works, at the same addresses as a real wedding.
  for (const [tab, heading] of [["Payments", "Payments"], ["Budget", "Budget"], ["Notes", "Notes"], ["Settings", "Settings"]] as const) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await page.goto("/w/example/health");
  await expect(page.getByRole("heading", { level: 1, name: "Money health check" })).toBeVisible();
  await page.goto("/w/example/suppliers/s-quinta");
  await expect(page.getByText("You’re looking around an example wedding.")).toBeVisible();
});

test("adding a payment to the example shows it, and saves nothing", async ({ page }) => {
  await page.goto("/w/example/payments");
  await page.getByRole("button", { name: "Add a payment by hand" }).click();
  const sheet = page.getByRole("dialog", { name: "Add payment" });
  await sheet.getByLabel("Who is it for?").fill("Cake – deposit");
  await sheet.getByLabel("Invoice number (optional)").fill("CK-77");
  await sheet.getByLabel("Amount", { exact: true }).fill("250");
  await sheet.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved: Cake – deposit" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Find a payment" }).fill("ck 77");
  await expect(page.getByText("Cake – deposit", { exact: true })).toBeVisible();
  await expect(page.getByText("Invoice CK-77", { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Cake – deposit", { exact: true })).toHaveCount(0); // nothing was saved
});

test("an address that isn't part of the example is not found", async ({ page }) => {
  const res = await page.goto("/w/example/nothing-here");
  expect(res?.status()).toBe(404);
});
