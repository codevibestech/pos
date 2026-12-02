import { test, expect, type Page } from "@playwright/test";
import { mockWorkspaceRequests } from "./api-request-fixture";

test("staff header connects collection, locked edit fields, month download and soft deletion", async ({
  page,
}) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto("/app/staff-attendance-payroll");
  const row = await addStaff(page);
  await row.getByRole("cell").first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit Staff", exact: true });
  for (const name of [
    "Salary payout type *",
    "Salary cycle",
    "Outstanding / opening balance (₹)",
    "Opening balance direction",
  ])
    await expect(editor.getByLabel(name, { exact: true })).toBeDisabled();
  await editor.getByLabel("Name *", { exact: true }).fill("Updated Staff");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Updated Staff", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Payment options", exact: true }).click();
  await page.getByRole("button", { name: "Collect Payment", exact: true }).click();
  const collection = page.getByRole("dialog", {
    name: "Collect payment · Updated Staff",
    exact: true,
  });
  await collection.getByLabel("Amount (₹) *", { exact: true }).fill("100");
  await collection.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Transactions", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Collection" })).toHaveCount(1);
  await page.getByLabel("Transaction type", { exact: true }).selectOption("Salary");
  await expect(page.getByText(/There are no payments for Updated Staff/)).toBeVisible();
  await page.getByLabel("Transaction type", { exact: true }).selectOption("Collection");
  await expect(page.getByRole("row").filter({ hasText: "Collection" })).toHaveCount(1);
  await page.getByRole("button", { name: "Details", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Salary Detail", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Staff App Access", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("staff-details-cards.png"), fullPage: true });
  await page.getByRole("button", { name: "Payroll", exact: true }).click();
  await expect(page.getByText("Current preview balance:").locator("..")).toContainText("1,100");
  await page.getByRole("button", { name: /Earnings/ }).click();
  await expect(page.getByRole("button", { name: /Earnings/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await page.screenshot({ path: test.info().outputPath("staff-payroll.png"), fullPage: true });
  await page.getByRole("button", { name: "Download attendance", exact: true }).click();
  await page.getByLabel("Download month", { exact: true }).fill("2026-10");
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const download = await downloadReady;
  expect(download.suggestedFilename()).toMatch(/staff-attendance-.*-2026-10\.csv$/);
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Delete staff", exact: true }).click();
  let confirmation = page.getByRole("dialog", { name: "Delete staff?", exact: true });
  await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Updated Staff", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Delete staff", exact: true }).click();
  confirmation = page.getByRole("dialog", { name: "Delete staff?", exact: true });
  await confirmation.getByRole("button", { name: "Delete staff", exact: true }).click();
  await expect(page.getByRole("button", { name: "Updated Staff", exact: true })).toHaveCount(0);
  expect(requests.filter((request) => request.method !== "GET")).toEqual([]);
});

async function addStaff(page: Page, name = "Preview Staff") {
  await page.getByRole("button", { name: "Add Staff", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add to attendance", exact: true });
  await dialog.getByLabel("Name *", { exact: true }).fill(name);
  await dialog.getByLabel(/Mobile number/).fill("9876543210");
  await dialog.getByLabel("Salary (₹) *", { exact: true }).fill("12000");
  await dialog.getByLabel("Outstanding / opening balance (₹)").fill("1000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  return page.getByRole("row").filter({ has: page.getByRole("button", { name, exact: true }) });
}

test("first-time staff workflow connects attendance, times, payments and history without API mutations", async ({
  page,
}) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto("/app/staff-attendance-payroll");
  await page.getByRole("button", { name: "Demo Staff", exact: true }).click();
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Delete staff", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete staff?", exact: true })
    .getByRole("button", { name: "Delete staff", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Start with your first staff member" }),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("staff-empty.png"), fullPage: true });
  await page.getByRole("button", { name: "Add Staff", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Add to attendance", exact: true });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Enter the staff name.", { exact: true })).toBeVisible();
  await expect(dialog.getByLabel("Name *", { exact: true })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  const row = await addStaff(page);
  await expect(row).toContainText("1,000");
  await row.getByRole("button", { name: "Present for Preview Staff", exact: true }).click();
  await expect(
    row.getByRole("button", { name: "Present for Preview Staff", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await row.getByRole("button", { name: "More attendance options for Preview Staff" }).click();
  await page.getByRole("button", { name: "Half Day", exact: true }).click();
  await expect(row.getByText("Half Day", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Edit times for Preview Staff" }).click();
  dialog = page.getByRole("dialog", { name: "Check in / Check out", exact: true });
  await dialog.getByLabel("Check in", { exact: true }).fill("09:30");
  await dialog.getByLabel("Check out", { exact: true }).fill("08:30");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Check out must follow");
  await dialog.getByLabel("Check out", { exact: true }).fill("18:00");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("09:30 — 18:00");
  await row.getByRole("button", { name: "Clear Dues", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Make payment · Preview Staff", exact: true });
  await dialog.getByLabel("Amount (₹) *", { exact: true }).fill("250.123");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("2 decimal places");
  await dialog.getByLabel("Amount (₹) *", { exact: true }).fill("250");
  await dialog
    .getByRole("button", { name: "Save", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
      button.click();
    });
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("750");
  await row.getByRole("button", { name: "Preview Staff", exact: true }).click();
  await expect(page.getByRole("region", { name: "Monthly staff attendance" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("staff-detail.png"), fullPage: true });
  await page.getByRole("button", { name: "Previous month", exact: true }).click();
  await page.getByRole("button", { name: "Next month", exact: true }).click();
  await expect(page.getByRole("button", { name: "Next month", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Details", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Staff details", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Payroll", exact: true }).click();
  await expect(page.getByText(/Salary accrual, last-month dues/)).toBeVisible();
  await page.getByRole("button", { name: "Transactions", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Payment history" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Salary" })).toHaveCount(1);
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Deactivate staff", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No staff match this filter" })).toBeVisible();
  await page.getByLabel("Staff type", { exact: true }).selectOption("Deactivated Staff");
  await expect(row).toContainText("Inactive");
  await expect(
    row.getByRole("button", { name: "Present for Preview Staff", exact: true }),
  ).toBeDisabled();
  expect(requests.filter((request) => request.method !== "GET")).toEqual([]);
});

test("settings defaults respect dates and manual marks, filters and fresh drafts stay usable", async ({
  page,
}) => {
  await mockWorkspaceRequests(page);
  await page.goto("/app/staff-attendance-payroll");
  const row = await addStaff(page);
  await page.getByRole("button", { name: "Attendance Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Attendance Settings", exact: true });
  await dialog.getByRole("switch", { name: "Mark present by default" }).check();
  await dialog.getByRole("button", { name: "Sun", exact: true }).click();
  await dialog.getByLabel("Hours", { exact: true }).fill("0");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("greater than zero");
  await dialog.getByLabel("Hours", { exact: true }).fill("8");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    row.getByRole("button", { name: "Present for Preview Staff", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await row.getByRole("button", { name: "Absent for Preview Staff", exact: true }).click();
  await row.getByRole("button", { name: "More attendance options for Preview Staff" }).click();
  await page.getByRole("button", { name: "Reset to default", exact: true }).click();
  await expect(
    row.getByRole("button", { name: "Present for Preview Staff", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Attendance date range").selectOption("yesterday");
  await expect(
    row.getByRole("button", { name: "Present for Preview Staff", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Attendance date range").selectOption("today");
  await page.getByLabel("Staff type", { exact: true }).selectOption("Salesman");
  await expect(page.getByRole("heading", { name: "No staff match this filter" })).toBeVisible();
  await page.getByRole("button", { name: "Show all staff", exact: true }).click();
  await addStaff(page, "Second Staff");
  await expect(page.getByRole("button", { name: "Second Staff", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("staff-populated.png"), fullPage: true });
  await page.reload();
  await expect(page.getByRole("button", { name: "Demo Staff", exact: true })).toBeVisible();
});

test("narrow short viewport keeps dialog actions reachable and dirty Escape preserves the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 620 });
  await mockWorkspaceRequests(page);
  await page.goto("/app/staff-attendance-payroll");
  await page.getByRole("button", { name: "Add Staff", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add to attendance", exact: true });
  await dialog.getByLabel("Name *", { exact: true }).fill("नया कर्मचारी");
  await page.keyboard.press("Escape");
  const confirmation = page.getByRole("dialog", {
    name: "Do you want to save your changes?",
    exact: true,
  });
  await expect(confirmation).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByLabel("Name *", { exact: true })).toHaveValue("नया कर्मचारी");
  await dialog.getByRole("button", { name: "Save", exact: true }).scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("staff-mobile.png"), fullPage: true });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await confirmation.getByRole("button", { name: "Don't Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
