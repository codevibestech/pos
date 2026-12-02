import { test, expect } from '@playwright/test';
import { auditBusinessId, mockWorkspaceRequests } from "./api-request-fixture";

test('Items shares one scope check across initial reads and does not reload on tab return', async ({ page, context }) => {
  const userId = '01900000-0000-7000-8000-000000000001';
  const businessId = '01900000-0000-7000-8000-000000000002';
  await page.addInitScript(({ businessId }) => localStorage.setItem('pos.web.session.v1', JSON.stringify({
    accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh-token-for-test', expiresIn: 3600,
    businessId, businesses: [{ id: businessId, name: 'Request policy fixture', role: 'owner' }],
    deviceId: null, counterCode: null,
  })), { businessId });
  const requests: string[] = [];
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    if (path === '/api/items/categories' && route.request().method() === 'POST') {
      const { name } = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { category: { id: '01900000-0000-7000-8000-000000000003', name, version: 1, archived: false } } });
      return;
    }
    const responses: Record<string, unknown> = {
      '/api/auth/config': { method: 'password', registrationEnabled: true },
      '/api/account/me': { userId, businessId, role: 'owner', deviceId: null },
      '/api/inventory/items': { items: [], lowStockCount: 0 },
      '/api/items/categories': { categories: [] },
      '/api/inventory/godowns': { godowns: [{ id: 'main', name: 'Main Godown', address: null, version: 1, archived: false }] },
    };
    await route.fulfill({ status: Object.hasOwn(responses, path) ? 200 : 500, json: responses[path] ?? { error: 'Unexpected request' } });
  });
  await page.clock.install();
  await page.goto('/app/home/items');
  await expect(page.getByText('No items match your filters.', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests.filter(path => path === '/api/account/me')).toHaveLength(2); // Auth restore + one inventory batch.
  for (const path of ['/api/inventory/items', '/api/items/categories', '/api/inventory/godowns']) {
    expect(requests.filter(value => value === path)).toHaveLength(1);
  }
  const initial = [...requests];
  const other = await context.newPage();
  await other.goto('about:blank');
  await other.bringToFront();
  await page.clock.fastForward(31_000);
  await page.bringToFront();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  expect(requests).toEqual(initial);
  await other.close();

  await page.getByRole('button', { name: 'Create Item', exact: true }).click();
  const item = page.getByRole('dialog', { name: 'Create New Item', exact: true });
  await item.getByRole('button', { name: 'Show item categories', exact: true }).click();
  await page.getByRole('button', { name: 'Add Category', exact: true }).click();
  const category = page.getByRole('dialog', { name: 'Create Category', exact: true });
  await category.getByLabel('Category Name', { exact: true }).fill('New request fixture category');
  const beforeSave = requests.length;
  await category.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(category).toHaveCount(0);
  await expect(item.getByRole('combobox', { name: 'Category', exact: true })).toHaveValue('New request fixture category');
  await page.waitForTimeout(500);
  expect(requests.slice(beforeSave)).toEqual(['/api/account/me', '/api/items/categories']);
});

test("stock history advances and goes back using the server offset", async ({ page }) => {
  const id = "01900000-0000-7000-8000-000000000044";
  const createdAt = "2026-11-30T12:00:00.000Z";
  await mockWorkspaceRequests(page, {
    "/api/inventory/items": {
      lowStockCount: 0,
      items: [{
        id, businessId: auditBusinessId, name: "Pagination fixture item", hsn: null, unit: "PCS",
        salePricePaise: 100, purchasePricePaise: 50, gstRateBp: 0, cessRateBp: 0, priceIsInclusive: 0,
        lowStockAtMilli: null, version: 1, createdAt, updatedAt: createdAt, deletedAt: null,
        stockQtyMilli: 1000, lowStock: false,
      }],
    },
    "/api/inventory/balances": { itemId: id, totalQtyMilli: 1000, balances: [] },
  });
  await page.route("**/api/inventory/movements?*", (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get("offset") ?? 0);
    return route.fulfill({
      json: {
        nextOffset: offset === 0 ? 50 : null,
        movements: [{
          id, itemId: id, godownId: "main", qtyMilli: 1000, reason: offset === 0 ? "opening" : "adjustment",
          refId: null, date: "2026-11-30", note: null, createdAt,
        }],
      },
    });
  });
  await page.goto("/app/home/items");
  await page.getByRole("button", { name: "Pagination fixture item", exact: true }).click();
  await page.getByRole("tab", { name: "Stock Details", exact: true }).click();
  const previous = page.getByRole("button", { name: "Previous", exact: true });
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(page.getByRole("cell", { name: "adjustment", exact: false })).toBeVisible();
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(page.getByRole("cell", { name: "opening", exact: false })).toBeVisible();
  await expect(previous).toBeDisabled();
});
