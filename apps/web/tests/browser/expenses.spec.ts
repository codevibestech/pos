import { test, expect } from "@playwright/test";
import { auditBusinessId, mockWorkspaceRequests } from "./api-request-fixture";
import { partyListEntrySchema, bankAccountSchema } from "@pos/contracts";

test("expense preview connects empty list, guarded create, detail, edit, reports and soft deletion", async ({
  page,
}) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto("/app/expenses");
  await expect(page.getByRole("heading", { name: "Record your first expense" })).toBeVisible();
  await page.getByRole("button", { name: "Create Expense", exact: true }).first().click();
  await page.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(page.getByText("Select an expense category.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Expense Category", { exact: true })).toBeFocused();
  await page
    .getByLabel("Expense Category", { exact: true })
    .selectOption({ label: "Bank Fee and Charges" });
  await page.getByLabel("Total Expense Amount", { exact: true }).fill("125.50");
  await page.getByLabel("Expense Note", { exact: true }).fill("Synthetic UI check");
  await page
    .getByRole("button", { name: "Save Preview", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
      button.click();
    });
  await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();
  await expect(page.locator(".expense-table-wrap tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "1", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Expense #1", exact: true })).toBeVisible();
  await expect(page.getByText("Synthetic UI check", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Total Expense Amount", { exact: true }).fill("150");
  await page.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(page.locator(".expense-table-wrap tbody tr")).toHaveCount(1);
  await expect(page.locator(".expense-table-wrap tbody")).toContainText("150.00");
  const dateRange = page.getByLabel("Expense date range", { exact: true });
  const period = await dateRange.inputValue();
  await dateRange.selectOption("Custom");
  await page.getByLabel("Expense range from", { exact: true }).fill("2026-11-30");
  await expect(page.getByLabel("Expense range to", { exact: true })).toHaveAttribute(
    "min",
    "2026-11-30",
  );
  await dateRange.selectOption(period);
  await page.getByRole("button", { name: "Expense Reports", exact: true }).click();
  await page.getByRole("button", { name: "Expense Category", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Expense Category Report" })).toBeVisible();
  await expect(page.locator("tbody")).toContainText("150.00");
  await page.getByRole("button", { name: "Back to expenses", exact: true }).click();
  await page.getByLabel("Search expenses", { exact: true }).fill("nothing-matches");
  await expect(
    page.getByRole("heading", { name: "No expenses match these filters" }),
  ).toBeVisible();
  await page.getByLabel("Search expenses", { exact: true }).fill("");
  await page.getByRole("button", { name: "Actions for 1", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete preview expense?" })
    .getByRole("button", { name: "Delete Preview", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Record your first expense" })).toBeVisible();
  expect(requests.filter((request) => request.method !== "GET")).toEqual([]);
});

test("expense GST party lookup uses existing scoped Parties and bank metadata, with pagination/search/retry", async ({
  page,
}, testInfo) => {
  const party = (index: number) =>
    partyListEntrySchema.parse({
      id: `01900000-0000-7000-8000-${String(index + 100).padStart(12, "0")}`,
      businessId: auditBusinessId,
      name: index === 26 ? "Last supplier" : `Synthetic party ${String(index).padStart(2, "0")}`,
      type: "supplier",
      categoryId: null,
      phone: index === 26 ? "9876543210" : null,
      version: 1,
      createdAt: "2026-11-30T00:00:00Z",
      updatedAt: "2026-11-30T00:00:00Z",
      archivedAt: null,
    });
  const parties = Array.from({ length: 27 }, (_, index) => party(index));
  const bank = bankAccountSchema.parse({
    id: "01900000-0000-7000-8000-000000000050",
    businessId: auditBusinessId,
    name: "Synthetic payment account",
    details: null,
    upiId: null,
    version: 1,
    archivedAt: null,
    openingEntry: null,
    createdAt: "2026-11-30T00:00:00Z",
    updatedAt: "2026-11-30T00:00:00Z",
    updatedByUserId: "01900000-0000-7000-8000-000000000001",
  });
  const requests = await mockWorkspaceRequests(page, {
    "/api/bank-accounts": { bankAccounts: [bank] },
  });
  let fail = true;
  const queries: URLSearchParams[] = [];
  await page.route("**/api/parties?*", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    if (fail) {
      await route.fulfill({
        status: 503,
        json: { error: { code: "unavailable", message: "Synthetic failure" } },
      });
      return;
    }
    const search = query.get("search")?.toLowerCase() ?? "";
    const matching = parties.filter((p) =>
      `${p.name} ${p.phone ?? ""}`.toLowerCase().includes(search),
    );
    const pageNo = Number(query.get("page") ?? "1");
    await route.fulfill({
      json: {
        parties: matching.slice((pageNo - 1) * 25, pageNo * 25),
        totalCount: matching.length,
        page: pageNo,
        perPage: 25,
      },
    });
  });
  await page.goto("/app/expenses/new");
  expect(queries).toHaveLength(0);
  await expect(page.getByLabel("Payment Mode", { exact: true })).toHaveValue("");
  await expect(
    page.getByLabel("Expense Category", { exact: true }).locator("option"),
  ).toContainText(["Select Category", "Bank Fee and Charges"]);
  await expect(page.getByRole("option", { name: "Raw Material", exact: true })).toHaveCount(1);
  await expect(page.getByRole("option", { name: "Rent Expense", exact: true })).toHaveCount(1);
  await page.getByRole("switch", { name: "Expense With GST", exact: true }).check();
  await expect(page.getByText("Select Party (optional)", { exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Select Party", exact: true }).click();
  await expect(page.getByText("Could not load parties.", { exact: false })).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("option", { name: "Synthetic party 00", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(page.getByRole("option", { name: "Last supplier", exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Select Party", exact: true }).fill("9876543210");
  await page.getByRole("option", { name: "Last supplier", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Select Party", exact: true })).toHaveValue(
    "Last supplier",
  );
  expect(queries.every((q) => q.get("includeArchived") === "false")).toBe(true);
  expect(queries.some((q) => q.get("page") === "2")).toBe(true);
  expect(queries.some((q) => q.get("search") === "9876543210")).toBe(true);
  await page.getByLabel("Payment Mode", { exact: true }).selectOption("Bank Transfer");
  await page.getByLabel("Payment Made From", { exact: true }).selectOption(bank.id);
  await expect(page.getByLabel("Payment Made From", { exact: true })).toHaveValue(bank.id);
  await page.getByLabel("Payment Mode", { exact: true }).selectOption("Cash");
  await expect(page.getByLabel("Payment Made From", { exact: true })).toHaveCount(0);
  await page.getByLabel("Payment Mode", { exact: true }).selectOption("UPI");
  await expect(page.getByLabel("Payment Made From", { exact: true })).toHaveValue("");
  expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("expense-connected-fields.png"),
    fullPage: true,
  });
  await page.getByLabel("Payment Made From", { exact: true }).selectOption(bank.id);
  await page
    .getByLabel("Expense Category", { exact: true })
    .selectOption({ label: "Raw Material" });
  await page.getByRole("button", { name: "Add Item", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Add Expense Items", exact: true });
  await picker.getByRole("button", { name: "+ Create New Item", exact: true }).click();
  const item = page.getByRole("dialog", { name: "Create New Expense Item", exact: true });
  await item.getByLabel("Item Name", { exact: true }).fill("Linked preview service");
  await item.getByLabel("Purchase Price", { exact: true }).fill("10");
  await item.getByRole("button", { name: "Save Preview", exact: true }).click();
  await picker
    .getByRole("checkbox", { name: "Select Linked preview service", exact: true })
    .check();
  await picker.getByRole("button", { name: "Add selected", exact: true }).click();
  await page.getByRole("button", { name: "Save Preview", exact: true }).click();
  await page.locator("tbody").getByRole("button", { name: "1", exact: true }).click();
  await expect(page.locator(".expense-detail-facts")).toContainText("Last supplier");
  await expect(page.locator(".expense-detail-facts")).toContainText(bank.name);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Select Party", exact: true })).toHaveValue(
    "Last supplier",
  );
  await expect(page.getByLabel("Payment Made From", { exact: true })).toHaveValue(bank.id);
});

test("GST expense item picker, charges and discount use shared preview calculations", async ({
  page,
}, testInfo) => {
  await mockWorkspaceRequests(page);
  await page.goto("/app/expenses/new");
  await page.getByRole("switch", { name: "Expense With GST", exact: true }).check();
  await page
    .getByLabel("Expense Category", { exact: true })
    .selectOption({ label: "Repair & Maintenance" });
  await page.getByRole("button", { name: "Add Item", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Add Expense Items", exact: true });
  await picker.getByRole("button", { name: "+ Create New Item", exact: true }).click();
  const item = page.getByRole("dialog", { name: "Create New Expense Item", exact: true });
  await item.getByLabel("Item Name", { exact: true }).fill("Preview service");
  await item.getByLabel("Purchase Price", { exact: true }).fill("100");
  await item.getByLabel("GST Tax rate", { exact: true }).selectOption("1800");
  await item.getByRole("button", { name: "Save Preview", exact: true }).click();
  await picker.getByRole("checkbox", { name: "Select Preview service", exact: true }).check();
  await picker.getByRole("button", { name: "Add selected", exact: true }).click();
  await page.getByLabel("Quantity for Preview service", { exact: true }).fill("2");
  await expect(page.locator(".expense-totals")).toContainText("236.00");
  await page.getByRole("button", { name: "+ Add Additional Charges", exact: true }).click();
  await page.getByLabel("Charge name 1", { exact: true }).fill("Preview delivery");
  await page.getByLabel("Charge amount 1", { exact: true }).fill("10");
  await page.getByLabel("Discount", { exact: true }).fill("6");
  await expect(page.locator(".expense-totals")).toContainText("240.00");
  await page.screenshot({ path: testInfo.outputPath("expense-editor.png"), fullPage: true });
  await page.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(page.locator("tbody")).toContainText("240.00");
  await page.getByRole("button", { name: "Expense Reports", exact: true }).click();
  await page.getByRole("button", { name: "Expense Transactions", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Expense Transaction Report" })).toBeVisible();
  await expect(page.locator("tbody")).toContainText("240.00");
});

test("expense categories/settings are editable locally and a dirty narrow draft can be discarded", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await mockWorkspaceRequests(page);
  await page.goto("/app/expenses/new");
  await page.getByRole("button", { name: "Add/Manage Category", exact: true }).click();
  await page.getByRole("button", { name: "+ New Expense Category", exact: true }).click();
  const category = page.getByRole("dialog", { name: "Create Expense Category", exact: true });
  await category.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(category.getByRole("alert")).toContainText("Enter a category name");
  await category.getByLabel("Category Name", { exact: true }).fill("Preview Category");
  await category.getByRole("button", { name: "Save Preview", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Add/Manage Category", exact: true })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page
    .getByLabel("Expense Category", { exact: true })
    .selectOption({ label: "Preview Category" });
  await page.getByRole("button", { name: "Quick Expense Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Quick Expense Settings", exact: true });
  await settings
    .getByRole("switch", { name: "Expense Prefix & Sequence Number", exact: true })
    .check();
  await settings.getByLabel("Sequence Number", { exact: true }).fill("0");
  await settings.getByRole("button", { name: "Save Preview", exact: true }).click();
  await expect(settings.getByRole("alert")).toBeVisible();
  await settings.getByLabel("Sequence Number", { exact: true }).fill("10");
  await settings.getByRole("button", { name: "Save Preview", exact: true }).click();
  await page.getByLabel("Total Expense Amount", { exact: true }).fill("25");
  await page.screenshot({ path: testInfo.outputPath("expense-mobile.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Do you want to save your changes?", exact: true })
    .getByRole("button", { name: "Don't Save", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();
});
