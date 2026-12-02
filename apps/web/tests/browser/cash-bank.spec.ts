import { test, expect, type Page } from "@playwright/test";
import { mockWorkspaceRequests } from "./api-request-fixture";

async function createAccount(
  page: Page,
  opening = "100",
  details = false,
  screenshotPath?: string,
) {
  await page.getByRole("button", { name: "Add New Account", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add Bank Account", exact: true });
  await dialog.getByLabel("Account Name", { exact: true }).fill("Synthetic bank");
  await dialog.getByLabel("Opening Balance (₹)", { exact: true }).fill(opening);
  if (details) {
    const toggle = dialog.getByRole("switch", { name: "Add Bank Details", exact: true });
    const bounds = await toggle.boundingBox();
    expect(bounds!.width).toBeLessThanOrEqual(48);
    expect(bounds!.height).toBeLessThanOrEqual(28);
    if (screenshotPath) await page.screenshot({ path: screenshotPath, fullPage: true });
    await dialog.getByRole("switch", { name: "Add Bank Details" }).check();
    await dialog.getByLabel("Bank Account Number", { exact: true }).fill("000123456789");
    await dialog.getByLabel("Re-enter Bank Account Number", { exact: true }).fill("000123456789");
    await dialog.getByLabel("Account Holder's Name", { exact: true }).fill("Synthetic owner");
    await dialog.getByLabel("IFSC Code", { exact: true }).fill("TEST0000001");
    await dialog.getByLabel("Bank Name", { exact: true }).fill("Test Bank");
    await dialog.getByLabel("Branch Name", { exact: true }).fill("Test Branch");
    await dialog.getByLabel("UPI ID", { exact: true }).fill("synthetic@test");
  }
  await dialog
    .getByRole("button", { name: "Save Preview", exact: true })
    .evaluate((b: HTMLButtonElement) => {
      b.click();
      b.click();
      b.click();
    });
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator(".cash-bank-account").filter({ hasText: "Synthetic bank" }),
  ).toHaveCount(1);
}

test("cash bank account create, view, edit, copy, recoverable delete and reset remain session only", async ({
  page,
}, testInfo) => {
  const requests = await mockWorkspaceRequests(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/app/cash-bank");
  await expect(page.getByRole("heading", { name: "No Transactions", exact: true })).toBeVisible();
  await createAccount(page, "100.01", true, testInfo.outputPath("cash-bank-account-form.png"));
  await expect(page.locator(".cash-bank-total")).toContainText("100.01");
  await expect(page.locator(".cash-bank-account-details")).toContainText("000123456789");
  await page.locator(".cash-bank-table-wrap tbody tr").first().locator("td").first().click();
  const opening = page.getByRole("dialog", { name: "Adjust Balance - Opening", exact: true });
  await expect(opening.getByLabel("Adjust money in", { exact: true })).toContainText(
    "Synthetic bank",
  );
  await expect(opening.getByLabel("Enter Amount", { exact: true })).toHaveValue("100.01");
  await expect(opening.getByLabel("Enter Amount", { exact: true })).toHaveAttribute("readonly", "");
  await expect(opening.getByLabel("Remarks", { exact: true })).toHaveValue("Opening Balance");
  await expect(opening.getByRole("button", { name: "+ Add Money", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(opening.getByRole("button", { name: "Save Preview", exact: true })).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("cash-adjustment-row-detail.png"),
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(opening).toHaveCount(0);
  await page.getByRole("button", { name: "Update Bank Details", exact: true }).click();
  await page.getByRole("button", { name: "Edit Bank Details", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit Bank Account", exact: true });
  await expect(edit.getByLabel("Opening Balance (₹)", { exact: true })).toBeDisabled();
  await edit.getByLabel("Account Name", { exact: true }).fill("Renamed synthetic bank");
  await edit.getByRole("button", { name: "Save Preview", exact: true }).click();
  await page.getByRole("button", { name: "Share Bank Details", exact: true }).click();
  const share = page.getByRole("dialog", { name: "Share Account Details", exact: true });
  await share.getByRole("button", { name: "Copy Account Number", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("000123456789");
  await share.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Update Bank Details", exact: true }).click();
  await page.getByRole("button", { name: "Delete Account", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete preview account?" })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect(
    page.locator(".cash-bank-account").filter({ hasText: "Renamed synthetic bank" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Update Bank Details", exact: true }).click();
  await page.getByRole("button", { name: "Delete Account", exact: true }).click();
  await page.getByRole("button", { name: "Delete Preview", exact: true }).click();
  await expect(page.locator(".cash-bank-total")).toContainText("100.01");
  await page.getByRole("button", { name: "Show deleted accounts", exact: true }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.locator(".cash-bank-account-details")).toContainText("Renamed synthetic bank");
  await page.screenshot({ path: testInfo.outputPath("cash-bank-desktop.png"), fullPage: true });
  await page.reload();
  await expect(page.locator(".cash-bank-total")).toContainText("0.00");
  expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
});

test("adjustments and transfers conserve balances, reject invalid precision, guard rapid saves and export rows", async ({
  page,
}) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto("/app/cash-bank");
  await createAccount(page);
  await page.getByRole("button", { name: "Transfer Money", exact: true }).click();
  const transfer = page.getByRole("dialog", { name: "Transfer Balance", exact: true });
  await transfer.getByLabel("Enter Amount (₹)", { exact: true }).fill("25.05");
  await transfer.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(
    transfer.getByText("Select a different destination account.", { exact: true }),
  ).toBeVisible();
  await transfer.getByLabel("Transfer money to", { exact: true }).selectOption("cash");
  await transfer.getByRole("button", { name: "+ Add Remarks", exact: true }).click();
  await transfer.getByLabel("Remarks", { exact: true }).fill("Synthetic transfer");
  await transfer
    .getByRole("button", { name: "Save Preview", exact: true })
    .evaluate((b: HTMLButtonElement) => {
      b.click();
      b.click();
      b.click();
    });
  await expect(transfer).toHaveCount(0);
  await expect(page.locator(".cash-bank-total")).toContainText("100.00");
  await expect(
    page.locator(".cash-bank-account").filter({ hasText: "Synthetic bank" }),
  ).toContainText("74.95");
  await expect(
    page.locator(".cash-bank-account").filter({ hasText: "Cash in hand" }),
  ).toContainText("25.05");
  await page.locator("tbody").getByRole("button", { name: "Transfer Money", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Transfer Money — 1", exact: true })).toContainText(
    "Synthetic transfer",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Add/Reduce Money", exact: true }).click();
  const adjust = page.getByRole("dialog", { name: "Adjust Balance", exact: true });
  await adjust.getByRole("button", { name: "− Reduce Money", exact: true }).click();
  await adjust.getByLabel("Enter Amount (₹)", { exact: true }).fill("0.001");
  await adjust.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(adjust.getByRole("alert")).toContainText("2 decimal places");
  await adjust.getByLabel("Enter Amount (₹)", { exact: true }).fill("80");
  await adjust.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(page.locator(".cash-bank-total")).toContainText("20.00");
  await expect(
    page.locator(".cash-bank-account").filter({ hasText: "Synthetic bank" }),
  ).toContainText(/[-−].*5\.05/);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Statement", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("cash-bank-preview-statement.csv");
  expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
});

test("account validation, date filters, dirty dialogs and narrow short layouts remain usable", async ({
  page,
}, testInfo) => {
  await mockWorkspaceRequests(page);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/app/cash-bank");
  const addAccount = page.getByRole("button", { name: "Add New Account", exact: true });
  await addAccount.focus();
  await addAccount.press("Enter");
  const account = page.getByRole("dialog", { name: "Add Bank Account", exact: true });
  await account.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(account.getByLabel("Account Name", { exact: true })).toBeFocused();
  await account.getByLabel("Account Name", { exact: true }).fill("Invalid details example");
  const bankDetails = account.getByRole("switch", { name: "Add Bank Details" });
  await bankDetails.press("Space");
  await expect(bankDetails).toBeChecked();
  await account.getByLabel("Bank Account Number", { exact: true }).fill("000123456789");
  await account.getByLabel("Re-enter Bank Account Number", { exact: true }).fill("000123456780");
  await account.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(
    account.getByText("Bank account numbers must match.", { exact: true }),
  ).toBeVisible();
  await expect(
    account.getByLabel("Re-enter Bank Account Number", { exact: true }),
  ).toHaveAccessibleDescription("Bank account numbers must match.");
  await account.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Don't Save", exact: true }).click();
  await expect(account).toHaveCount(0);
  await createAccount(page);
  await page.getByLabel("Transaction period", { exact: true }).selectOption("Custom");
  await page.getByLabel("From date", { exact: true }).fill("2026-12-02");
  await page.getByLabel("To date", { exact: true }).fill("2026-12-01");
  await expect(page.getByRole("alert")).toContainText("Choose a valid start");
  await page.getByLabel("Transaction period", { exact: true }).selectOption("Today");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Add/Reduce Money", exact: true }).click();
  const adjust = page.getByRole("dialog", { name: "Adjust Balance", exact: true });
  await adjust.getByLabel("Enter Amount (₹)", { exact: true }).fill("0.05");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(adjust).toHaveCount(0);
  await expect(page.locator(".cash-bank-total")).toContainText("100.05");
  await expect(page.locator(".cash-bank-table-wrap tbody tr").first()).toBeInViewport({
    ratio: 0.5,
  });
  const table = page.locator(".cash-bank-table-wrap");
  await expect(table.getByRole("columnheader", { name: "Date", exact: true })).toHaveCSS(
    "position",
    "sticky",
  );
  expect(await table.evaluate((region) => region.scrollWidth > region.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("cash-bank-narrow.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
