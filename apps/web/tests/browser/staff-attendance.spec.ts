import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { account, api, createShop, phone, sessionKey } from "./fixtures";

const staffPage = "/app/staff-attendance-payroll";
const staffDate = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());

async function openStaff(page: Page) {
  const owner = await account(page.request);
  await page.addInitScript(({ key, session }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
  }, { key: sessionKey, session: owner.session });
  await page.goto(staffPage);
  await expect(page.getByRole("heading", { name: "Start with your first staff member" })).toBeVisible();
  return { authorization: "Bearer " + owner.session.accessToken };
}

function staffRow(page: Page, name: string) {
  return page.getByRole("row").filter({
    has: page.getByRole("button", { name, exact: true }),
  });
}

async function fillStaff(page: Page, name: string) {
  await page.getByRole("button", { name: "Add Staff", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add to attendance", exact: true });
  await dialog.getByLabel("Name *", { exact: true }).fill(name);
  await dialog.getByLabel(/Mobile number/).fill(phone().slice(3));
  await dialog.getByLabel("Salary (₹) *", { exact: true }).fill("12000");
  await dialog.getByLabel("Outstanding / opening balance (₹)").fill("1000.25");
  return dialog;
}

async function addStaff(page: Page, name: string) {
  const dialog = await fillStaff(page, name);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  return staffRow(page, name);
}

test("staff create, days, monthly records and reactivation persist across reload", async ({ page }) => {
  await openStaff(page);
  const name = "Live Attendance";
  const dialog = await fillStaff(page, name);
  await expect(dialog.getByLabel("Staff type", { exact: true })).toHaveCount(0);
  await dialog.getByLabel("Name *", { exact: true }).clear();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByLabel("Name *", { exact: true })).toBeFocused();
  await dialog.getByLabel("Name *", { exact: true }).fill(name);
  const creates: Array<{ mutationId: string; staffType: string }> = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/staff" && request.method() === "POST")
      creates.push(request.postDataJSON());
  });
  await dialog.getByRole("button", { name: "Save", exact: true }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
    button.click();
  });
  await expect(dialog).toHaveCount(0);
  expect(creates).toHaveLength(1);
  expect(creates[0]?.staffType).toBe("Staff");

  const row = staffRow(page, name);
  await row.getByRole("button", { name: "More attendance options for " + name }).click();
  await page.getByRole("button", { name: "Half Day", exact: true }).click();
  await expect(row.getByText("Half Day", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Edit times for " + name }).click();
  const time = page.getByRole("dialog", { name: "Check in / Check out", exact: true });
  await time.getByLabel("Check in", { exact: true }).fill("09:30");
  await time.getByLabel("Check out", { exact: true }).fill("08:30");
  await time.getByRole("button", { name: "Save", exact: true }).click();
  await expect(time.getByRole("alert")).toContainText("Check out must follow");
  await time.getByLabel("Check out", { exact: true }).fill("18:00");
  await time.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("09:30 — 18:00");

  await page.reload();
  await expect(row).toContainText("09:30 — 18:00");
  await row.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("region", { name: "Monthly staff attendance" })).toContainText("09:30");
  await page.getByRole("button", { name: "Previous month", exact: true }).click();
  await page.getByRole("button", { name: "Next month", exact: true }).click();
  await expect(page.getByRole("region", { name: "Monthly staff attendance" })).toContainText("18:00");
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Deactivate staff", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No staff match this filter" })).toBeVisible();
  await page.getByLabel("Staff type", { exact: true }).selectOption("Deactivated Staff");
  await expect(row).toContainText("Inactive");
  await expect(row.getByRole("button", { name: "Present for " + name })).toBeDisabled();
  await row.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Reactivate staff", exact: true }).click();
  await page.getByLabel("Staff type", { exact: true }).selectOption("All");
  await expect(row).toContainText("09:30 — 18:00");
});

test("settings distinguish display defaults from saved marks and clear a saved day", async ({ page }) => {
  const headers = await openStaff(page);
  const name = "Attendance Defaults";
  const row = await addStaff(page, name);
  await page.getByRole("button", { name: "Attendance Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Attendance Settings", exact: true });
  await dialog.getByRole("switch", { name: "Mark present by default" }).check();
  await dialog.getByRole("button", { name: "Sun", exact: true }).click();
  await dialog.getByLabel("Hours", { exact: true }).fill("0");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("greater than zero");
  await dialog.getByLabel("Hours", { exact: true }).fill("7");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const present = row.getByRole("button", { name: "Present for " + name, exact: true });
  const absent = row.getByRole("button", { name: "Absent for " + name, exact: true });
  await expect(present).toHaveAttribute("aria-pressed", "true");
  const saved = async () => (await page.request.get(api + "/staff/daily-attendance?date=" + staffDate(), { headers })).json();
  expect((await saved()).totals.P).toBe(0);
  await absent.click();
  await expect(absent).toHaveAttribute("aria-pressed", "true");
  expect((await saved()).totals.A).toBe(1);
  await row.getByRole("button", { name: "More attendance options for " + name }).click();
  await page.getByRole("button", { name: "Reset to default", exact: true }).click();
  await expect(present).toHaveAttribute("aria-pressed", "true");
  const { rows, totals } = await saved();
  expect(rows[0].attendance).toMatchObject({ code: null, version: 2 });
  expect(totals.A).toBe(0);
  await page.reload();
  await expect(present).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Attendance Settings", exact: true }).click();
  await expect(dialog.getByLabel("Hours", { exact: true })).toHaveValue("7");
});

test("live payroll, Clear Dues and payment forms stay visible without posting", async ({ page }) => {
  await openStaff(page);
  const otherStaff = "Second Payroll Staff";
  await addStaff(page, otherStaff);
  const name = "Payroll Layout";
  const row = await addStaff(page, name);
  const rosterHeader = page.locator(".staff-header");
  await expect(rosterHeader.getByRole("heading", { name: "Staff Attendance and Payroll" })).toBeVisible();
  await expect(rosterHeader.getByRole("button", { name: "Attendance Settings" })).toBeEnabled();
  const paymentWrites: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && /payment|transaction|expense|payroll/i.test(new URL(request.url()).pathname))
      paymentWrites.push(request.url());
  });

  await row.getByRole("button", { name: "Clear Dues", exact: true }).click();
  const pay = page.getByRole("dialog", { name: "Make payment · " + name, exact: true });
  await pay.getByLabel("Amount (₹) *", { exact: true }).fill("250.123");
  await pay.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pay.getByRole("alert")).toContainText("2 decimal places");
  await pay.getByLabel("Amount (₹) *", { exact: true }).fill("250");
  await pay.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pay.getByRole("alert")).toContainText("payment posting is unavailable");
  await expect(pay.getByLabel("Amount (₹) *", { exact: true })).toHaveValue("250");
  await pay.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Don't Save", exact: true }).click();

  await row.press("Enter");
  const directory = page.getByRole("complementary", { name: "Staff directory" });
  await expect(directory.getByRole("button", { name: new RegExp(name) })).toHaveAttribute("aria-current", "true");
  await directory.getByRole("button", { name: new RegExp(otherStaff) }).click();
  await expect(page.getByRole("heading", { name: otherStaff, exact: true })).toBeVisible();
  await directory.getByRole("button", { name: "Add Staff" }).click();
  const addDialog = page.getByRole("dialog", { name: "Add to attendance", exact: true });
  await expect(addDialog).toBeVisible();
  await addDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await directory.getByRole("button", { name: new RegExp(name) }).click();
  await expect(directory.getByRole("button", { name: new RegExp(name) })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Make Payment", exact: true })).toBeVisible();
  const attendanceTab = page.getByRole("tab", { name: "Attendance", exact: true });
  await attendanceTab.focus();
  await attendanceTab.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Payroll", exact: true })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Payroll" })).toBeVisible();
  await page.getByRole("tab", { name: "Payroll", exact: true }).press("Home");
  await expect(attendanceTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Payment options", exact: true }).click();
  await page.getByRole("button", { name: "Collect Payment", exact: true }).click();
  const collect = page.getByRole("dialog", { name: "Collect payment · " + name, exact: true });
  await expect(collect.getByLabel("Payment type *")).toHaveValue("Collection");
  await collect.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("tab", { name: "Payroll", exact: true }).click();
  await expect(page.getByText("Last month (due)", { exact: true })).toBeVisible();
  await expect(page.getByText("Payments (outgoing)", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Transactions", exact: true }).click();
  await expect(page.getByText("Staff payment history is unavailable.")).toBeVisible();
  const transactionRange = page.getByLabel("Transaction date range");
  await transactionRange.selectOption("30");
  await page.getByRole("tab", { name: "Payroll", exact: true }).click();
  await page.getByRole("tab", { name: "Transactions", exact: true }).click();
  await expect(transactionRange).toHaveValue("30");
  expect(paymentWrites).toEqual([]);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit Staff", exact: true });
  await expect(editor.getByLabel("Salary (₹) *", { exact: true })).toBeDisabled();
  await editor.getByLabel("Name *", { exact: true }).fill("Updated Staff");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Updated Staff", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Download attendance", exact: true }).click();
  await page.getByLabel("Download month", { exact: true }).fill("2025-11");
  const monthRead = page.waitForRequest((request) =>
    new URL(request.url()).searchParams.get("month") === "2025-11");
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await monthRead;
  expect((await downloadReady).suggestedFilename()).toMatch(/^staff-attendance-.*-2025-11\.csv$/);
  await page.getByRole("button", { name: "Staff actions", exact: true }).click();
  await page.getByRole("button", { name: "Delete staff", exact: true }).click();
  const deletion = page.getByRole("dialog", { name: "Delete staff?", exact: true });
  await expect(deletion).toContainText("Deletion is currently unavailable.");
  await deletion.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("a lost save response retries the same command and business switch clears the roster", async ({ page }) => {
  await openStaff(page);
  const name = "Retry Staff";
  const commands: Array<{ id: string; mutationId: string }> = [];
  await page.route(/\/api\/staff\/?$/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    commands.push(route.request().postDataJSON());
    if (commands.length > 1) return route.continue();
    const upstream = await route.fetch();
    expect(upstream.status()).toBe(201);
    await route.abort("failed");
  });

  const dialog = await fillStaff(page, name);
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Name *", { exact: true })).toHaveValue(name);
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(2);
  expect(commands[0]).toEqual(commands[1]);
  await expect(staffRow(page, name)).toHaveCount(1);
  await createShop(page, "Other staff business");
  await page.goto(staffPage);
  await expect(page.getByRole("heading", { name: "Start with your first staff member" })).toBeVisible();
  await expect(staffRow(page, name)).toHaveCount(0);
});

test("a stale staff edit keeps the draft and reloads the latest profile", async ({ page }) => {
  const headers = await openStaff(page);
  const name = "Concurrent Staff";
  const mobile = "+447700900123";
  const created = await page.request.post(api + "/staff", {
    headers,
    data: {
      id: randomUUID(),
      mutationId: randomUUID(),
      name,
      phone: mobile,
      staffType: "Staff",
      pay: { payout: "Monthly", salaryPaise: 800_000, cycleDay: 1, openingBalancePaise: 0 },
    },
  });
  expect(created.status()).toBe(201);
  const staff = await created.json();
  await page.reload();
  const row = staffRow(page, name);
  await row.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit Staff", exact: true });
  await expect(editor.getByLabel(/Mobile number/)).toHaveValue(mobile);
  await editor.getByLabel("Name *", { exact: true }).fill("My draft");
  const update = await page.request.patch(api + "/staff/" + staff.id, {
    headers,
    data: { mutationId: randomUUID(), baseVersion: staff.version, changes: { name: "Latest staff" } },
  });
  expect(update.status()).toBe(200);

  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByRole("alert")).toContainText("This record changed");
  await expect(editor.getByLabel("Name *", { exact: true })).toHaveValue("My draft");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Don't Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Latest staff", exact: true })).toBeVisible();
});

test("a linked staff member takes attendance and accepts initial pay in the same profile", async ({ page }) => {
  const headers = await openStaff(page);
  const invitee = await account(page.request);
  const name = "Linked Attendance";
  const invitation = await page.request.post(api + "/businesses/current/user-invitations", {
    headers,
    data: {
      id: randomUUID(),
      membershipId: randomUUID(),
      mutationId: randomUUID(),
      phone: invitee.phone,
      displayName: name,
      role: "staff",
    },
  });
  expect(invitation.status()).toBe(201);
  const pending = await invitation.json();
  const acceptance = await page.request.post(api + "/account/user-invitations/" + pending.invitation.id + "/accept", {
    headers: { authorization: "Bearer " + invitee.session.accessToken },
    data: { token: pending.delivery.token, mutationId: randomUUID() },
  });
  expect(acceptance.status()).toBe(200);
  await page.reload();

  const row = staffRow(page, name);
  const present = row.getByRole("button", { name: "Present for " + name, exact: true });
  await present.click();
  await expect(present).toHaveAttribute("aria-pressed", "true");
  await row.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit Staff", exact: true });
  await expect(editor.getByLabel(/Mobile number/)).toBeDisabled();
  await editor.getByLabel("Salary (₹) *", { exact: true }).fill("8000.50");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.getByRole("tab", { name: "Details", exact: true }).click();
  await expect(page.getByText(/8,000\.50/)).toBeVisible();
  await page.getByRole("button", { name: "Back to staff attendance" }).click();
  await expect(present).toHaveAttribute("aria-pressed", "true");
});

test("narrow short viewport keeps dialog actions, draft, and table scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 620 });
  await openStaff(page);
  await page.getByRole("button", { name: "Add Staff", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add to attendance", exact: true });
  await dialog.getByLabel("Name *", { exact: true }).fill("नया कर्मचारी");
  await page.keyboard.press("Escape");
  const confirmation = page.getByRole("dialog", { name: "Do you want to save your changes?", exact: true });
  await expect(confirmation).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByLabel("Name *", { exact: true })).toHaveValue("नया कर्मचारी");
  await dialog.getByRole("button", { name: "Save", exact: true }).scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await confirmation.getByRole("button", { name: "Don't Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
