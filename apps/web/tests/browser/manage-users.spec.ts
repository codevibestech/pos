import { expect, test, type Page } from "@playwright/test";
import { uuidv7 } from "uuidv7";
import { account, api, password, phone, sessionKey } from "./fixtures";

const ownerPage = "/app/settings/users";
const memberTable = (page: Page) => page.getByRole("table", { name: "Business users", exact: true });
const activityTable = (page: Page) => page.getByRole("table", { name: "User management activity", exact: true });
const userDetails = (page: Page) => page.getByRole("region", { name: "User details", exact: true });

async function openOwner(page: Page) {
  const owner = await account(page.request);
  await page.addInitScript(({ key, session }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
  }, { key: sessionKey, session: owner.session });
  await page.goto(ownerPage);
  await expect(memberTable(page)).toContainText("Owner");
  return owner;
}

async function chooseRole(dialog: ReturnType<Page["getByRole"]>, role: string) {
  await dialog.getByRole("button", { name: "User Role", exact: true }).click();
  await dialog.getByRole("option", { name: role, exact: true }).click();
}

const addUserDialog = (page: Page) => page.getByRole("dialog", { name: "Add User", exact: true });

async function takeLink(page: Page) {
  const share = page.getByRole("dialog", { name: "Share Invitation", exact: true });
  await expect(share).toBeVisible();
  const link = new URL(await share.getByLabel("Invitation link").inputValue());
  expect(link.search).toBe("");
  expect(new URLSearchParams(link.hash.slice(1)).has("token")).toBe(true);
  await share.getByRole("button", { name: "Done", exact: true }).click();
  return link;
}

async function signInOnInvitation(page: Page, phoneNumber: string) {
  await page.getByLabel("Mobile number", { exact: true }).fill(phoneNumber);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login", exact: true }).click();
}

test("Manage Users invites, accepts, edits, audits and revokes a real membership", async ({ page, browser }) => {
  const owner = await openOwner(page);
  const filters = page.getByRole("group", { name: "Manage users filters", exact: true });
  const search = filters.getByRole("button", { name: "Search users", exact: true });
  const role = filters.getByLabel("User role filter", { exact: true });
  const status = filters.getByLabel("User status filter", { exact: true });
  const addUser = page.getByRole("button", { name: "Add New User", exact: true });
  await expect(search).toBeVisible();
  const controls = await Promise.all([search, role, status, addUser].map((control) => control.boundingBox()));
  const centers = controls.map((box) => box ? box.y + box.height / 2 : Infinity);
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2);
  await expect(memberTable(page).getByRole("cell", { name: "You", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add Your CA", exact: true }).click();
  const caDialog = addUserDialog(page);
  const caSave = caDialog.getByRole("button", { name: "Save", exact: true });
  await expect(caSave).toBeInViewport();
  await expect(caSave).toBeDisabled();
  await expect(caDialog.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
  await caDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(caDialog).toHaveCount(0);
  const invitee = await account(page.request);
  await page.getByRole("button", { name: "Add New User", exact: true }).click();
  const draft = addUserDialog(page);
  await expect(draft.getByLabel("Email ID (Optional)", { exact: true })).toHaveCount(0);
  await draft.getByLabel("Name", { exact: true }).fill("Attendance Invite");
  await draft.getByLabel("Mobile Number", { exact: true }).fill(invitee.phone.slice(3));
  const save = draft.getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect(draft.getByText("Select a user role.")).toBeVisible();
  await chooseRole(draft, "Staff");
  await save.click();
  const link = await takeLink(page);
  const pending = memberTable(page).getByRole("row").filter({ hasText: "Attendance Invite" });
  await expect(pending).toHaveCount(1);
  await expect(pending).toContainText("Pending");
  await expect(page.getByRole("table", { name: "Business invitations", exact: true })).toHaveCount(0);
  await pending.getByRole("button", { name: "Actions for Attendance Invite", exact: true }).click();
  await page.getByRole("button", { name: "Edit User", exact: true }).click();
  const pendingEdit = page.getByRole("dialog", { name: "Edit User", exact: true });
  await expect(pendingEdit.getByLabel("Name", { exact: true })).toHaveValue("Attendance Invite");
  await expect(pendingEdit.getByLabel("Name", { exact: true })).toBeDisabled();
  await pendingEdit.getByRole("button", { name: "Cancel", exact: true }).click();
  await pending.getByRole("link", { name: "Attendance Invite", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Manage User", exact: true })).toBeVisible();
  await expect(userDetails(page)).toContainText("Invitation expiry");
  await page.reload();
  await expect(userDetails(page)).toContainText("Attendance Invite");
  await expect(userDetails(page)).toContainText("Pending");
  await userDetails(page).getByRole("button", { name: "Edit", exact: true }).click();
  await expect(pendingEdit.getByLabel("Mobile Number", { exact: true })).toHaveValue(invitee.phone);
  await expect(pendingEdit.getByLabel("Mobile Number", { exact: true })).toBeDisabled();
  const pendingRole = pendingEdit.getByRole("button", { name: "User Role", exact: true });
  await expect(pendingRole).toHaveText("Staff");
  await expect(pendingRole).toBeDisabled();
  await expect(pendingEdit.getByText("Role changes are available after the invitation is accepted.")).toBeVisible();
  await expect(pendingEdit.getByText("View & download payslips")).toBeVisible();
  await expect(pendingEdit.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await pendingEdit.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("link", { name: "Back to Manage Users", exact: true }).click();

  const recipient = await browser.newPage({ baseURL: link.origin });
  try {
    await recipient.goto(link.href);
    await signInOnInvitation(recipient, owner.phone);
    await recipient.getByRole("button", { name: "Accept invitation", exact: true }).click();
    await expect(recipient.getByRole("alert")).toContainText("invited phone account");
    await recipient.getByRole("button", { name: "Use a different account", exact: true }).click();
    await signInOnInvitation(recipient, invitee.phone);
    await recipient.getByRole("button", { name: "Accept invitation", exact: true }).click();
    await expect(recipient).toHaveURL(/\/app\/dashboard$/);
    await recipient.goto(ownerPage);
    await expect(recipient.getByRole("region", { name: "Your business membership" })).toContainText("Attendance Invite · Staff");
    await expect(recipient.getByRole("button", { name: "Add New User", exact: true })).toHaveCount(0);

    await page.reload();
    const joined = memberTable(page).getByRole("row").filter({ hasText: "Attendance Invite" });
    await expect(joined).toHaveCount(1);
    await expect(joined).toContainText("Joined");
    await expect(memberTable(page).getByRole("link", { name: "Open Staff Attendance for Attendance Invite" }))
      .toHaveAttribute("href", "/app/staff-attendance-payroll");
    const staff = await page.request.get(api + "/staff", { headers: { authorization: "Bearer " + owner.session.accessToken } });
    expect(staff.ok()).toBe(true);
    expect(await staff.text()).toContain("Attendance Invite");
    await page.getByRole("button", { name: "Search users", exact: true }).click();
    await page.getByRole("textbox", { name: "Search users", exact: true }).fill(invitee.phone.slice(3));
    await expect(memberTable(page).locator("tbody tr")).toHaveCount(1);
    await joined.getByRole("link", { name: "Attendance Invite", exact: true }).click();
    const directory = page.getByRole("complementary", { name: "User directory", exact: true });
    await expect(directory.getByRole("link", { name: /Attendance Invite/ })).toHaveAttribute("aria-current", "page");
    await expect(userDetails(page).getByRole("heading", { name: "Role and Access", exact: true })).toBeVisible();
    await expect(userDetails(page).getByRole("button", { name: "Get Staff App link", exact: true })).toBeDisabled();
    await expect(userDetails(page).getByRole("switch", { name: "Geo-tracking", exact: true })).toBeDisabled();
    await expect(userDetails(page).getByRole("switch", { name: "Order-taking", exact: true })).toBeDisabled();
    await expect(userDetails(page).getByRole("switch", { name: "Collections", exact: true })).toBeDisabled();
    await userDetails(page).getByRole("button", { name: "Edit", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit User", exact: true });
    await expect(edit.getByLabel("Mobile Number", { exact: true })).toBeDisabled();
    await chooseRole(edit, "Manager");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(userDetails(page)).toContainText("Manager");
    await page.getByRole("link", { name: "Back to Manage Users", exact: true }).click();
    await expect(memberTable(page)).toContainText("Manager");

    const usersTab = page.getByRole("tab", { name: /Number of Users/ });
    const activitiesTab = page.getByRole("tab", { name: /Activities Performed/ });
    await usersTab.press("ArrowRight");
    await expect(activitiesTab).toBeFocused();
    await expect(activitiesTab).toHaveAttribute("aria-selected", "true");
    await expect(activityTable(page)).toContainText("Invitation accepted");
    await expect(activityTable(page)).toContainText("User updated");
    const dates = page.getByLabel("Filter activities by date");
    await dates.selectOption("Yesterday");
    await expect(activitiesTab).toContainText("Yesterday");
    await expect(page.getByText("No activities found. Try different filters.", { exact: true })).toBeVisible();
    await dates.selectOption("Custom");
    const custom = page.getByRole("dialog", { name: "Custom Date Range", exact: true });
    await custom.getByRole("button", { name: "OK", exact: true }).click();
    await expect(custom.getByLabel("Start Date", { exact: true })).toBeFocused();
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
    await custom.getByLabel("Start Date", { exact: true }).fill(today);
    await custom.getByLabel("End Date", { exact: true }).fill(today);
    await custom.getByRole("button", { name: "OK", exact: true }).click();
    await expect(activitiesTab).toContainText("Custom Date Range");
    await expect(activityTable(page)).toContainText("User updated");
    await page.getByRole("button", { name: "Filter activities by type", exact: true }).click();
    await page.getByRole("option", { name: "User updated", exact: true }).click();
    await expect(activityTable(page).locator("tbody tr")).toHaveCount(1);

    const prior = await recipient.evaluate((key) => JSON.parse(localStorage.getItem(key)!), sessionKey);
    await usersTab.click();
    await memberTable(page).getByRole("button", { name: "Actions for Attendance Invite", exact: true }).click();
    await page.getByRole("button", { name: "Delete User", exact: true }).click();
    const revokeResponse = page.waitForResponse((response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/revoke"),
    );
    await page.getByRole("button", { name: "Yes, Delete", exact: true }).click();
    expect((await revokeResponse).status()).toBe(200);
    await expect(memberTable(page)).not.toContainText("Attendance Invite");
    await page.getByLabel("User status filter").selectOption("revoked");
    await expect(memberTable(page)).toContainText("Revoked");
    const denied = await recipient.request.get(api + "/businesses/current/user-membership", {
      headers: { authorization: "Bearer " + prior.accessToken },
    });
    expect(denied.status()).toBe(403);
  } finally {
    await recipient.close();
  }
});

test("Manage Users CA invitation is retry-safe and can renew or cancel on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openOwner(page);
  await page.goto("/app/settings/ca-reports-sharing");
  const details = page.getByRole("dialog", { name: "CA Details", exact: true });
  await expect(details.getByRole("button", { name: "Save Details", exact: true })).toBeDisabled();
  await expect(details.getByLabel("CA WhatsApp Number", { exact: true })).toBeDisabled();
  await details.getByRole("button", { name: "Close CA Details", exact: false }).click();
  await expect(page.getByRole("switch", { name: "Enable Sharing" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save Changes", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "CA Details", exact: true }).click();
  await details.getByRole("link", { name: "Add Your CA", exact: true }).click();
  const draft = addUserDialog(page);
  await expect(draft.getByLabel("Business", { exact: true })).toBeDisabled();
  await draft.getByRole("button", { name: "User Role", exact: true }).click();
  await expect(draft.getByRole("listbox", { name: "User Role", exact: true }).getByRole("option")).toHaveCount(1);
  await draft.getByRole("option", { name: "CA", exact: true }).click();
  await draft.getByLabel("Name", { exact: true }).fill("External Accountant");
  await draft.getByLabel("Mobile Number", { exact: true }).fill(phone());
  const email = draft.getByLabel("Email ID (Optional)", { exact: true });
  await email.fill("invalid-email");
  const save = draft.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeInViewport();
  const commands: Array<{ id: string; membershipId: string; mutationId: string; role: string; email: string }> = [];
  await page.route("**/api/businesses/current/user-invitations", async (route) => {
    commands.push(route.request().postDataJSON());
    if (commands.length === 1) {
      const upstream = await route.fetch();
      expect(upstream.ok()).toBe(true);
      await route.fulfill({ status: 503, json: { error: { code: "unavailable", message: "Connection interrupted" } } });
    } else await route.continue();
  });
  await save.click();
  await expect(email).toBeFocused();
  await expect(draft.getByText("Enter a valid email address.", { exact: true })).toBeVisible();
  expect(commands).toHaveLength(0);
  await email.fill("ca@example.test");
  await save.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); button.click(); });
  await expect(page.getByText("Connection interrupted", { exact: true })).toBeVisible();
  expect(commands).toHaveLength(1);
  await expect(draft.getByLabel("Name", { exact: true })).toHaveValue("External Accountant");
  await save.click();
  await page.getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Invitation link copied." })).toBeVisible();
  const original = await takeLink(page);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(original.href);
  expect(commands).toHaveLength(2);
  expect(commands[0]).toEqual(commands[1]);
  expect(commands[0]?.role).toBe("accountant");
  expect(commands[0]?.email).toBe("ca@example.test");
  await expect(page).toHaveURL(/\/app\/settings\/users$/);
  const users = memberTable(page);
  await expect(users.getByRole("row").filter({ hasText: "External Accountant" })).toHaveCount(1);
  await users.getByRole("link", { name: "External Accountant", exact: true }).click();
  await expect(userDetails(page).getByRole("heading", { name: "External Accountant", exact: true })).toBeVisible();
  const sidebar = page.getByRole("complementary", { name: "User directory", exact: true });
  const [directoryBox, contentBox] = await Promise.all([sidebar.boundingBox(), userDetails(page).boundingBox()]);
  expect(directoryBox).not.toBeNull();
  expect(contentBox).not.toBeNull();
  expect(contentBox!.y).toBeGreaterThanOrEqual(directoryBox!.y + directoryBox!.height - 1);
  expect(contentBox!.width).toBeLessThanOrEqual(390);
  await userDetails(page).getByRole("button", { name: "Renew invite link", exact: true }).click();
  await page.getByRole("button", { name: "Generate new link", exact: true }).click();
  const renewed = await takeLink(page);
  expect(renewed.pathname).toBe(original.pathname);
  expect(renewed.hash).not.toBe(original.hash);
  await userDetails(page).getByRole("button", { name: "Cancel invitation", exact: true }).click();
  await page.getByRole("dialog", { name: "Cancel invitation?", exact: true }).getByRole("button", { name: "Cancel invitation", exact: true }).click();
  await expect(users).not.toContainText("External Accountant");
  await page.getByLabel("User status filter", { exact: true }).selectOption("cancelled");
  await expect(users).toContainText("External Accountant");
  await expect(users).toContainText("Cancelled");
});

test("Manage Users loads and reopens a pending invitation from a later directory page", async ({ page }) => {
  const owner = await openOwner(page);
  const invite = (displayName: string) => page.request.post(api + "/businesses/current/user-invitations", {
    headers: { authorization: "Bearer " + owner.session.accessToken },
    data: { id: uuidv7(), membershipId: uuidv7(), mutationId: uuidv7(), displayName, phone: phone(), role: "staff" },
  });
  const older = await invite("Older directory result");
  expect(older.status()).toBe(201);
  const filler = await Promise.all(Array.from({ length: 25 }, (_, index) => invite(`More recent invite ${index}`)));
  expect(filler.every((response) => response.status() === 201)).toBe(true);

  await page.reload();
  const users = memberTable(page);
  await expect(users.getByRole("row").filter({ hasText: "More recent invite" })).toHaveCount(25);
  await expect(users).not.toContainText("Older directory result");
  await page.getByRole("button", { name: "Search users", exact: true }).click();
  await page.getByRole("textbox", { name: "Search users", exact: true }).fill("Older directory result");
  await expect(page.getByText("Load more to check additional invitation records.")).toBeVisible();
  await page.getByRole("button", { name: "Load more users", exact: true }).click();
  await users.getByRole("link", { name: "Older directory result", exact: true }).click();
  await expect(page).toHaveURL(/invitationPage=2/);
  await page.reload();
  await expect(userDetails(page)).toContainText("Older directory result");
  await expect(userDetails(page)).toContainText("Pending");
});
