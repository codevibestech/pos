import { test, expect } from '@playwright/test';
import { auditBusinessId, mockWorkspaceRequests } from './api-request-fixture';
import { account, login, createShop, api, sessionKey } from './fixtures';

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
      '/api/inventory/items/search': { items: [], totalCount: 0, page: 1, perPage: 25, summary: { lowStockCount: 0, categoryCounts: [] } },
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
  for (const path of ['/api/inventory/items/search', '/api/items/categories', '/api/inventory/godowns']) {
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

test('the Items card and Reports menu open the API-backed Low Stock Summary', async ({ page }) => {
  const categoryId = '01900000-0000-7000-8000-000000000003';
  const createdAt = '2026-11-30T12:00:00.000Z';
  await mockWorkspaceRequests(page, {
    '/api/items/categories': { categories: [{ id: categoryId, name: 'Supplies', version: 1, archived: false }] },
  });
  const requests: URLSearchParams[] = [];
  const inventoryRefresh = Promise.withResolvers<void>();
  let holdInventoryRefresh = false;
  await page.route('**/api/inventory/items/search?*', async route => {
    const query = new URL(route.request().url()).searchParams;
    requests.push(query);
    if (holdInventoryRefresh && query.get('includeSummary') === 'true') await inventoryRefresh.promise;
    const currentPage = Number(query.get('page') ?? 1);
    const totalCount = query.get('categoryId') ? 0 : 26;
    const rowCount = totalCount === 0 ? 0 : currentPage === 1 ? 25 : 1;
    const items = Array.from({ length: rowCount }, (_, index) => {
      const number = (currentPage - 1) * 25 + index + 1;
      return {
        id: `01900000-0000-7000-8000-${String(number).padStart(12, '0')}`, businessId: auditBusinessId,
        name: `Low-stock fixture ${number}`, sku: `LOW-${number}`, hsn: null, unit: 'PCS',
        salePricePaise: 100, purchasePricePaise: 50, gstRateBp: 0, cessRateBp: 0, priceIsInclusive: 0,
        lowStockAtMilli: 2000, version: 1, createdAt, updatedAt: createdAt, deletedAt: null,
        stockQtyMilli: 1000, lowStock: true,
      };
    });
    await route.fulfill({ json: {
      items, totalCount, page: currentPage, perPage: 25,
      ...(query.get('includeSummary') === 'true' && { summary: { lowStockCount: 26, categoryCounts: [] } }),
    } });
  });

  await page.clock.install();
  await page.goto('/app/home/items');
  await page.getByRole('link', { name: 'Low Stock 26', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Low Stock Summary' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Low-stock fixture 1', exact: true })).toBeVisible();
  const firstRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Low-stock fixture 1', exact: true }) });
  await expect(firstRow.getByRole('cell', { name: '1 PCS', exact: true })).toBeVisible();
  await expect(firstRow.getByRole('cell', { name: '2 PCS', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '26 items' })).toBeVisible();
  expect(requests.at(-1)?.get('lowStock')).toBe('true');

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const lastItem = page.getByRole('link', { name: 'Low-stock fixture 26', exact: true });
  await expect(lastItem).toHaveAttribute('href', '/app/home/items?item=01900000-0000-7000-8000-000000000026');
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  expect(requests.at(-1)?.get('page')).toBe('2');

  await page.getByRole('combobox', { name: 'Filter by item category' }).selectOption(categoryId);
  await expect(page.getByText('No low-stock items match this filter.')).toBeVisible();
  expect(requests.at(-1)?.get('page')).toBe('1');
  expect(requests.at(-1)?.get('categoryId')).toBe(categoryId);

  await page.clock.fastForward(31_000);
  holdInventoryRefresh = true;
  try {
    const refreshRequest = page.waitForRequest(request => {
      const url = new URL(request.url());
      return url.pathname === '/api/inventory/items/search' && url.searchParams.get('includeSummary') === 'true';
    });
    await page.getByRole('link', { name: 'Back to Items' }).click();
    await refreshRequest;
    await expect(page.getByRole('button', { name: 'Low-stock fixture 1', exact: true })).toBeVisible();
    await expect(page.getByText('Refreshing', { exact: true })).toHaveCount(0);
  } finally {
    inventoryRefresh.resolve();
  }
  await page.getByTitle('Open inventory reports', { exact: true }).click();
  await page.getByRole('link', { name: 'Low Stock Summary', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Low-stock fixture 1', exact: true })).toBeVisible();
});

test('stock adjustment blocks batched items from both entry points and saves for untracked items', async ({ page }) => {
  const batchId = '01900000-0000-7000-8000-000000000041';
  const plainId = '01900000-0000-7000-8000-000000000042';
  const createdAt = '2026-11-30T12:00:00.000Z';
  const baseItem = {
    businessId: auditBusinessId, type: 'product', hsn: null, unit: 'PCS', salePricePaise: 100,
    purchasePricePaise: 50, gstRateBp: 0, cessRateBp: 0, priceIsInclusive: 0,
    lowStockAtMilli: null, version: 1, createdAt, updatedAt: createdAt, deletedAt: null,
    stockQtyMilli: 1000, lowStock: false,
  };
  const items = [
    { ...baseItem, id: batchId, name: 'Batched fixture', tracking: { mode: 'batch', batches: [] } },
    { ...baseItem, id: plainId, name: 'Untracked fixture', tracking: { mode: 'none' } },
  ];
  await mockWorkspaceRequests(page, {
    '/api/inventory/balances': { itemId: plainId, totalQtyMilli: 1000, balances: [{ godownId: 'main', qtyMilli: 1000 }] },
    '/api/inventory/movements': { movements: [], nextOffset: null },
  });
  const batchedDetail = Promise.withResolvers<void>();
  await page.route('**/api/inventory/items/search?*', async route => {
    const id = new URL(route.request().url()).searchParams.get('itemId');
    if (id === batchId) await batchedDetail.promise;
    const rows = id ? items.filter(item => item.id === id) : items;
    await route.fulfill({ json: { items: rows, totalCount: rows.length, page: 1, perPage: 25 } });
  });
  const adjustments: unknown[] = [];
  await page.route('**/api/inventory/adjustments', async route => {
    adjustments.push(route.request().postDataJSON());
    await route.fulfill({ status: 201, json: { movements: [] } });
  });

  await page.goto('/app/home/items');
  await page.getByRole('button', { name: 'Actions for Batched fixture', exact: true }).click();
  const adjust = page.getByRole('button', { name: 'Adjust Stock', exact: true });
  const adjustmentDialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Adjust Stock Quantity', exact: true }) });
  const batchHint = 'Stock adjustments are unavailable for batched items.';
  await expect(adjust).toBeDisabled();
  await expect(adjust).toHaveAccessibleDescription(batchHint);
  const hintButton = page.getByRole('button', { name: 'About Adjust Stock' });
  await expect(page.getByText(batchHint, { exact: true })).toBeHidden();
  await hintButton.focus();
  await expect(page.getByRole('tooltip', { name: batchHint, exact: true })).toBeVisible();
  await expect(adjustmentDialog).toHaveCount(0);

  await page.keyboard.press('Escape');
  try {
    await page.getByRole('button', { name: 'Batched fixture', exact: true }).click();
    const loading = page.getByRole('status').filter({ hasText: 'Loading item details' });
    await expect(loading.locator('.pos-skeleton-card').first()).toBeVisible();
    await expect(loading.getByText('Loading item details')).toHaveClass('sr-only');
    await expect(page.getByRole('button', { name: 'Back to Inventory', exact: true })).toHaveCount(0);
  } finally {
    batchedDetail.resolve();
  }
  await expect(page.getByRole('heading', { name: 'Batched fixture', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to Inventory', exact: true })).toBeVisible();
  await expect(adjust).toBeDisabled();
  await expect(adjust).toHaveAccessibleDescription(batchHint);
  await expect(page.getByText(batchHint, { exact: true })).toBeHidden();
  await expect(page.getByText('Preview', { exact: true })).toHaveCount(0);
  await expect(adjustmentDialog).toHaveCount(0);
  expect(adjustments).toHaveLength(0);

  await page.getByRole('button', { name: 'Untracked fixture', exact: false }).click();
  await expect(adjust).toBeEnabled();
  await adjust.click();
  await expect(adjustmentDialog).toBeVisible();
  await adjustmentDialog.getByRole('combobox', { name: /^Godown/ }).selectOption('main', { timeout: 5000 });
  await adjustmentDialog.getByRole('textbox', { name: /Adjust quantity/ }).fill('2');
  await adjustmentDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(adjustmentDialog).toHaveCount(0);
  expect(adjustments).toEqual([expect.objectContaining({ itemId: plainId, godownId: 'main', qtyMilli: 2000 })]);
});

test("stock history advances and goes back using the server offset", async ({ page }) => {
  const id = "01900000-0000-7000-8000-000000000044";
  const createdAt = "2026-11-30T12:00:00.000Z";
  await mockWorkspaceRequests(page, {
    "/api/inventory/items/search": {
      page: 1, perPage: 25, totalCount: 1,
      summary: { lowStockCount: 0, categoryCounts: [] },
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

test('Inventory browsing and invoice picking use real server pages and exact SKU lookup', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  await createShop(page, 'Inventory catalogue fixture');
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  const headers = { authorization: 'Bearer ' + session.accessToken };
  for (let index = 0; index < 26; index++) {
    const label = String(index).padStart(2, '0');
    const response = await request.post(api + '/items', { headers, data: {
      id: crypto.randomUUID(), name: 'Catalogue Item ' + label, sku: 'CAT-' + label, type: 'service',
    } });
    expect(response.status()).toBe(201);
  }
  const paths: string[] = [];
  page.on('request', request => { paths.push(new URL(request.url()).pathname) });
  await page.goto('/app/home/items');
  await expect(page.getByRole('button', {name:'Catalogue Item 00', exact:true})).toBeVisible();
  await expect(page.getByRole('button', {name:'Catalogue Item 25', exact:true})).toHaveCount(0);
  await page.getByRole('button', {name:'Next', exact:true}).click();
  await expect(page.getByRole('button', {name:'Catalogue Item 25', exact:true})).toBeVisible();
  await page.getByRole('button', {name:'Catalogue Item 25', exact:true}).click();
  await expect(page.getByRole('heading', {name:'Catalogue Item 25', exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', {name:'Catalogue Item 25', exact:true})).toBeVisible();
  await page.setViewportSize({ width: 390, height: 720 });
  const directory = page.getByRole('complementary', { name: 'Inventory items', exact: true });
  await expect(directory.getByRole('textbox', { name: 'Search items', exact: true })).toBeVisible();
  await directory.getByRole('combobox', { name: 'Select item', exact: true }).selectOption({ label: 'Catalogue Item 00' });
  await expect(page.getByRole('heading', { name: 'Catalogue Item 00', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', {name:'Back to Inventory', exact:true}).click();
  await expect(page).not.toHaveURL(/item=/);
  await expect(page.getByRole('button', {name:'Catalogue Item 00', exact:true})).toBeVisible();
  const searchBox = page.getByRole('textbox', {name:'Search items', exact:true});
  await searchBox.fill('CAT-25');
  await expect(searchBox).toHaveValue('CAT-25');
  await expect(page.getByText('Page 1 of 1 · 1 items', {exact:true})).toBeVisible();
  await expect(page.getByRole('button', {name:'Catalogue Item 25', exact:true})).toBeVisible();

  await page.goto('/app/home/vouchers/sales_invoice/create');
  await page.getByRole('button', {name:'+ Add Item', exact:true}).click();
  const picker = page.getByRole('dialog', {name:'Add Items to Bill', exact:true});
  await picker.getByRole('button', {name:'Set quantity for Catalogue Item 00', exact:true}).click();
  await page.getByRole('dialog', {name:'Quantity: Catalogue Item 00', exact:true}).getByRole('button', {name:'Save', exact:true}).click();
  await picker.getByRole('button', {name:'Next', exact:true}).click();
  await picker.getByRole('button', {name:'Set quantity for Catalogue Item 25', exact:true}).click();
  await page.getByRole('dialog', {name:'Quantity: Catalogue Item 25', exact:true}).getByRole('button', {name:'Save', exact:true}).click();
  await picker.getByRole('button', {name:'Show 2 item(s) selected', exact:true}).click();
  await expect(picker.getByText('Catalogue Item 00', {exact:true})).toBeVisible();
  await expect(picker.getByText('Catalogue Item 25', {exact:true})).toBeVisible();
  await picker.getByRole('button', {name:'Add to Bill [F7]', exact:true}).click();
  await page.getByRole('button', {name:'Scan Barcode', exact:true}).click();
  const scan = picker.getByRole('textbox', {name:'Search items', exact:true});
  await scan.fill('cat-24');
  await scan.press('Enter');
  await expect(page.getByRole('dialog', {name:'Quantity: Catalogue Item 24', exact:true})).toBeVisible();
  expect(paths).not.toContain('/api/inventory/items');
});


test('item editor saves, reopens and clears catalogue metadata against the API', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  await createShop(page, 'Item fields fixture');
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  const headers = { authorization: 'Bearer ' + session.accessToken };
  const categoryResponse = await request.post(api + '/items/categories', { headers, data: {
    name: 'Fixture supplies', mutationId: crypto.randomUUID(),
  }});
  expect(categoryResponse.status()).toBe(201);
  const { category } = await categoryResponse.json();
  const fieldId = crypto.randomUUID();
  const itemSettings = await request.patch(api + '/businesses/current/item-settings', { headers, data: {
    mutationId: crypto.randomUUID(), baseVersion: 0,
    changes: { mrpEnabled: true, customFields: [{ id: fieldId, name: 'Finish', archived: false }] },
  }});
  expect(itemSettings.status()).toBe(200);
  expect((await request.post(api + '/items', { headers, data: {
    id: crypto.randomUUID(), name: 'Existing HSN fixture', hsn: '3401',
  }})).status()).toBe(201);
  const itemName = 'Metadata fixture product';
  const read = async () => {
    const response = await request.get(api + '/inventory/items/search', { headers, params: { search: itemName } });
    expect(response.status()).toBe(200);
    const { items } = await response.json();
    expect(items).toHaveLength(1);
    return items[0];
  };
  await page.goto('/app/home/items');
  await page.getByRole('button', { name: 'Create Item', exact: true }).click();
  const editor = page.locator('dialog[open]').filter({ has: page.getByRole('button', { name: 'Save Item', exact: true }) });
  await editor.getByPlaceholder('Enter item name').fill(itemName);
  await editor.getByRole('button', { name: 'Show item categories', exact: true }).click();
  await page.getByRole('dialog', { name: 'Item categories' }).getByRole('button', { name: 'Fixture supplies', exact: true }).click();
  await editor.getByRole('switch', { name: 'Show Item in Online Store' }).check();
  await editor.getByRole('button', { name: 'Stock Details', exact: true }).click();
  await editor.getByLabel('Item Code / SKU').fill('META-001');
  await editor.getByRole('button', { name: 'Find HSN Code', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search by HSN Code or Item Name' }).fill('Existing HSN fixture');
  await page.getByRole('button', { name: /Existing HSN fixture.*3401/ }).click();
  await expect(editor.getByLabel('HSN Code', {exact:true})).toHaveValue('3401');
  await editor.getByPlaceholder('Enter description').fill('Test item description');
  await editor.getByRole('button', { name: 'Add image placeholder' }).click();
  await editor.getByRole('button', { name: '+ Alternative Unit', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Secondary Unit' }).fill('Box');
  await page.getByRole('option', { name: 'Box (BOX)', exact: true }).click();
  await editor.getByRole('textbox', { name: /Conversion Rate/ }).fill('12');
  await editor.getByRole('button', { name: 'Pricing Details', exact: true }).click();
  await editor.getByLabel('Sales Price', { exact: true }).filter({ visible: true }).fill('120');
  await editor.getByRole('combobox', { name: 'Sales price tax mode', exact: true }).filter({ visible: true }).selectOption('with');
  await editor.getByRole('combobox', { name: 'Purchase price tax mode', exact: true }).selectOption('without');
  await editor.getByRole('textbox', { name: 'MRP', exact: true }).fill('150.25');
  await editor.getByLabel('Discount on Sales Price', {exact:true}).fill('12.5');
  await editor.getByRole('button', { name: 'Custom Fields', exact: true }).click();
  await editor.getByLabel('Finish', { exact: true }).fill('Brushed steel');
  await editor.getByRole('button', { name: 'Save Item', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(await read()).toMatchObject({ salePriceIncludesTax: true, purchasePriceIncludesTax: false, mrpPaise: 15025 });
  const saved = await read();
  expect(saved).toMatchObject({
    type: 'product', categoryId: category.id, sku: 'META-001', hsn: '3401',
    unit: 'PCS', description: 'Test item description', showInOnlineStore: true,
    salePricePaise: 12000, alternativeUnit: {unit:'BOX', primaryQtyMilli:12000},
    salesDiscount: {kind:'percent', basisPoints:1250}, image:{kind:'placeholder'},
    customFields: [{id:fieldId,name:'Finish',value:'Brushed steel'}],
  });

  const { itemSettings: settings } = await itemSettings.json();
  expect((await request.patch(api + '/businesses/current/item-settings', { headers, data: {
    mutationId: crypto.randomUUID(), baseVersion: settings.version, changes: { mrpEnabled: false },
  }})).status()).toBe(200);

  await page.goto('/app/home/items?item=' + saved.id);
  await expect(page.getByRole('heading', {name:itemName, exact:true})).toBeVisible();
  await expect(page.getByText('Test item description', {exact:true})).toBeVisible();
  await expect(page.getByText('12.50%', {exact:true})).toBeVisible();
  await expect(page.getByText('Brushed steel', {exact:true})).toBeVisible();
  await expect(page.getByText('1 BOX = 12 PCS', {exact:true})).toBeVisible();
  await page.getByRole('button', {name:'Edit',exact:true}).click();
  await expect(editor.getByRole('switch',{name:'Show Item in Online Store'})).toBeChecked();
  await editor.getByRole('switch',{name:'Show Item in Online Store'}).uncheck();
  await editor.getByRole('button', {name:'Show item categories',exact:true}).click();
  await page.getByRole('button', {name:'No category',exact:true}).click();
  await editor.getByRole('button', {name:'Stock Details',exact:true}).click();
  await expect(editor.getByLabel('Item Code / SKU')).toHaveValue('META-001');
  await editor.getByLabel('Item Code / SKU').clear();
  await editor.getByLabel('HSN Code', {exact:true}).clear();
  await editor.getByPlaceholder('Enter description').clear();
  await editor.getByRole('button', {name:'Remove image placeholder'}).click();
  await editor.getByRole('button', {name:/Remove Alternative Unit/}).click();
  await editor.getByRole('button', {name:'Pricing Details',exact:true}).click();
  await expect(editor.getByRole('textbox', { name: 'MRP', exact: true })).toHaveCount(0);
  await editor.getByLabel('Discount on Sales Price', {exact:true}).clear();
  await editor.getByRole('button', {name:'Custom Fields',exact:true}).click();
  await editor.getByLabel('Finish', {exact:true}).clear();
  await editor.getByRole('button', {name:'Save Item',exact:true}).click();
  await expect(editor).toHaveCount(0);
  expect(await read()).toMatchObject({
    mrpPaise: 15025, version: saved.version + 1, type: 'product', categoryId: null, sku: null, hsn: '',
    unit: 'PCS', description: null, showInOnlineStore: false, salePricePaise: 12000,
    alternativeUnit: null, salesDiscount: null, image: null, customFields: [],
  });
});


test('service fields reopen correctly and the invoice picker reads the saved item', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  await createShop(page, 'Service fields fixture');
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  const headers = { authorization: 'Bearer ' + session.accessToken };
  const name = 'Fixture repair service';
  await page.goto('/app/home/items');
  await page.getByRole('button', { name: 'Create Item', exact: true }).click();
  const editor = page.locator('dialog[open]').filter({ has: page.getByRole('button', { name: 'Save Item', exact: true }) });
  await editor.getByPlaceholder('Enter item name').fill(name);
  await editor.getByRole('radio', { name: 'Service', exact: true }).check();
  await editor.getByRole('combobox', { name: 'Measuring Unit', exact: true }).fill('Units');
  await page.getByRole('option', { name: 'Units (UNT)', exact: true }).click();
  await editor.getByRole('button', { name: 'Stock Details', exact: true }).click();
  await expect(editor.getByRole('button', { name: '+ Alternative Unit', exact: true })).toBeDisabled();
  await expect(editor.getByRole('button', { name: '+ Enable Low Stock Quantity Warning', exact: true })).toBeDisabled();
  await editor.getByLabel('Item Code / SKU').fill('REPAIR-01');
  await editor.getByLabel('HSN Code', { exact: true }).fill('9983');
  await editor.getByRole('button', { name: 'Pricing Details', exact: true }).click();
  await editor.getByLabel('Sales Price', { exact: true }).filter({ visible: true }).fill('250');
  await editor.getByRole('button', { name: 'Save Item', exact: true }).click();
  await expect(editor).toHaveCount(0);

  const response = await request.get(api + '/inventory/items/search', { headers, params: { sku: 'REPAIR-01' } });
  expect(response.status()).toBe(200);
  const { items: [service] } = await response.json();
  expect(service).toMatchObject({
    type: 'service', hsn: '9983', unit: 'UNT', sku: 'REPAIR-01', salePricePaise: 25000,
    stockQtyMilli: 0, lowStockAtMilli: null, alternativeUnit: null,
  });
  await page.goto('/app/home/items?item=' + service.id);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(editor.getByRole('radio', { name: 'Service', exact: true })).toBeChecked();
  await expect(editor.getByRole('radio', { name: 'Product', exact: true })).toBeEnabled();
  await expect(editor.getByRole('combobox', { name: 'Measuring Unit', exact: true })).toHaveValue('Units (UNT)');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.goto('/app/home/vouchers/sales_invoice/create');
  await page.getByRole('button', { name: '+ Add Item', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Add Items to Bill', exact: true });
  await picker.getByRole('textbox', { name: 'Search items', exact: true }).fill('9983');
  await expect(picker.getByRole('row', { name: /Fixture repair service.*REPAIR-01.*250\.00/ })).toBeVisible();
  await picker.getByRole('button', { name: 'Set quantity for ' + name, exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Quantity: ' + name, exact: true })).toBeVisible();
});

test('Inventory changes unused types and omits stock conversion from the Web row menu', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  await createShop(page, 'Item lifecycle fixture');
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  const headers = { authorization: 'Bearer ' + session.accessToken };
  const id = crypto.randomUUID();
  const name = 'Lifecycle UI fixture';
  const created = await request.post(api + '/items', { headers, data: { id, name } });
  expect(created.status()).toBe(201);
  await page.goto('/app/home/items');
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.locator('dialog[open]').filter({ has: page.getByRole('button', { name: 'Save Item', exact: true }) });
  await editor.getByRole('radio', { name: 'Service', exact: true }).check();
  await editor.getByRole('button', { name: 'Save Item', exact: true }).click();
  await expect(editor).toHaveCount(0);

  const stockedId = crypto.randomUUID();
  const stockedName = 'Batch conversion UI fixture';
  expect((await request.post(api + '/items', { headers, data: { id: stockedId, name: stockedName } })).status()).toBe(201);
  expect((await request.post(api + '/inventory/opening-stock', { headers, data: {
    mutationId: crypto.randomUUID(), date: '2026-05-01', itemId: stockedId, godownId: 'main', qtyMilli: 2000,
  }})).status()).toBe(201);
  await page.goto('/app/home/items');
  await page.getByRole('button', { name: 'Actions for ' + stockedName, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Adjust Stock', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Convert Stock to Batch', exact: true })).toHaveCount(0);
});
