import { expect, test } from "@playwright/test";
import { mockWorkspaceRequests } from "./api-request-fixture";

for (const width of [1280, 390]) {
  test(`login drawer preserves focus and its dismissal rules at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 650 });
    await page.route("**/api/auth/config", (route) =>
      route.fulfill({ json: { method: "password", registrationEnabled: true } }),
    );
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Login", exact: true }).first();
    const openDrawer = async () => {
      if (width === 390) await page.getByRole("button", { name: "Toggle menu" }).click();
      await trigger.press("Enter");
    };
    await openDrawer();
    const drawer = page.getByRole("dialog", { name: "Login", exact: true });
    const phone = drawer.getByLabel("Mobile number", { exact: true });
    await expect(phone).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath(`login-drawer-${width}.png`) });

    if (width === 1280) await page.mouse.click(20, 320);
    else await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    if (width === 1280) await expect(trigger).toBeFocused();

    await openDrawer();
    const password = drawer.getByLabel("Password", { exact: true });
    await password.fill("Unsaved test password");
    await page.keyboard.press("Escape");
    const confirmation = page.getByRole("dialog", { name: "Discard sign-in details?" });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole("button", { name: "Stay", exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(password).toHaveValue("Unsaved test password");
    await drawer.getByRole("button", { name: "Close", exact: true }).click();
    await confirmation.getByRole("button", { name: "Discard and leave" }).click();
    await expect(drawer).toHaveCount(0);
  });
}

test("expense action menu dismisses on Escape and outside click", async ({ page }, testInfo) => {
  await mockWorkspaceRequests(page);
  await page.goto("/app/expenses");
  const menu = page.getByRole("button", { name: "Expense Reports", exact: true });
  const category = page.getByRole("button", { name: "Expense Category", exact: true });
  await menu.press("Enter");
  await expect(category).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("expense-action-menu.png") });
  await category.focus();
  await page.keyboard.press("Escape");
  await expect(category).toHaveCount(0);
  await expect(menu).toBeFocused();
  await menu.click();
  await expect(category).toBeVisible();
  await page.getByRole("heading", { name: "Expenses", exact: true }).click();
  await expect(category).toHaveCount(0);
});

test("workspace popovers preserve Escape and the current focus targets", async ({ page }) => {
  await mockWorkspaceRequests(page);
  await page.goto("/app/expenses");
  const menus = [
    {
      trigger: "Switch business: Request policy fixture",
      panel: "Switch Business",
      focus: "Switch business: Request policy fixture",
    },
    { trigger: "More create actions", panel: "Create actions", focus: "Create Sales Invoice" },
  ];
  for (const { trigger, panel, focus } of menus) {
    const button = page.getByRole("button", { name: trigger, exact: true });
    const group = page.getByRole("group", { name: panel, exact: true });
    await button.press("Enter");
    await expect(group).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(group).toHaveCount(0);
    await expect(page.getByRole("button", { name: focus, exact: true })).toBeFocused();
  }
});
