import { test, expect } from '@playwright/test';
import { partySchema } from '@pos/contracts';
import { auditBusinessId, auditUserId, mockEditableParty, mockWorkspaceRequests } from './api-request-fixture';

test('invoice item picker caches its server page and supports keyboard opening and closing', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto('/app/home/items');
  await expect(page.getByText('No items match your filters.', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Create Sales Invoice', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create Sales Invoice', exact: true })).toBeVisible();
  const before = requests.length;
  const add = page.getByRole('button', { name: '+ Add Item', exact: true });
  await add.focus();
  await page.keyboard.press('Enter');
  const picker = page.getByRole('dialog', { name: 'Add Items to Bill', exact: true });
  await expect(picker).toBeVisible();
  await expect(picker.getByText('No items found.', { exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  expect(requests.slice(before)).toEqual([
    { method: 'GET', path: '/api/account/me' },
    { method: 'GET', path: '/api/inventory/items/search' },
  ]);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  const afterFirstOpen = requests.length;
  await add.click();
  await expect(picker.getByText('No items found.', { exact: true })).toBeVisible();
  expect(requests).toHaveLength(afterFirstOpen);
});

test('unsupported Bank/QR overrides remain visible and payment account reads stay lazy and cached', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto('/app/home/vouchers/sales_invoice/create');
  await expect(page.getByRole('heading', { name: 'Create Sales Invoice', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests.map(request => request.path).sort()).toEqual(['/api/account/me', '/api/auth/config']);
  expect(requests.some(request => request.path === '/api/bank-accounts')).toBe(false);
  await expect(page.getByRole('button', { name: 'Add Bank Account', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add Payment QR', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '+ Add / Split Payment', exact: true }).click();
  await page.getByLabel('Payment method', { exact: true }).selectOption('bank');
  await expect.poll(() => requests.filter(request => request.path === '/api/bank-accounts').length).toBe(1);
  await page.getByLabel('Payment method', { exact: true }).selectOption('cash');
  await page.getByLabel('Payment method', { exact: true }).selectOption('upi');
  expect(requests.filter(request => request.path === '/api/bank-accounts')).toHaveLength(1);
});

test('Parties uses list balances without fan-out and preserves grouped reads and stale-tab policy', async ({ page }) => {
  const parties = Array.from({ length: 5 }, (_, index) => ({
    id: `01900000-0000-7000-8000-${String(index + 3).padStart(12, '0')}`, businessId: auditBusinessId,
    name: `Audit party ${index}`, type: 'customer', categoryId: null, phone: null, version: 1, balancePaise: index === 4 ? 12345 : 0,
    createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', archivedAt: null,
  }));
  const requests = await mockWorkspaceRequests(page, {
    '/api/parties': { parties, totalCount: 5, page: 1, perPage: 25 },
    '/api/parties/summary': { scope: 'active-parties', asOfDate: '2026-11-27', totalParties: 5, toCollectPaise: 12345, toPayPaise: 0, overdueReceivablePaise: 0, overduePayablePaise: 0 },
  });
  await page.route('**/api/parties?*', async route => {
    requests.push({ method: 'GET', path: '/api/parties' });
    expect(new URL(route.request().url()).searchParams.get('includeBalance')).toBe('true');
    const descending = new URL(route.request().url()).searchParams.get('sortOrder') === 'desc';
    await route.fulfill({ json: { parties: descending ? [...parties].reverse() : parties, totalCount: 5, page: 1, perPage: 25 } });
  });
  let balances = 0;
  await page.route('**/api/parties/*/balance', async route => {
    balances++;
    await route.fulfill({ json: { partyId: new URL(route.request().url()).pathname.split('/')[3], asOfDate: '2026-11-27', balancePaise: 0, receivablePaise: 0, payablePaise: 0 } });
  });
  await page.clock.install();
  await page.goto('/app/home/parties');
  await expect(page.getByRole('row', { name: /Audit party 4/ })).toContainText('123.45');
  await page.waitForLoadState('networkidle');
  expect(balances).toBe(0);
  expect(requests.filter(request => request.path === '/api/account/me')).toHaveLength(2);
  expect(requests.filter(request => request.path === '/api/parties/custom-fields')).toHaveLength(0);
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/parties' && new URL(response.url()).searchParams.get('sortOrder') === 'desc'),
    page.getByRole('button', { name: 'Party Name', exact: true }).click(),
  ]);
  await expect(page.getByRole('columnheader', { name: 'Party Name', exact: true })).toHaveAttribute('aria-sort', 'descending');
  await expect(page.locator('.parties-table tbody tr').first()).toContainText('Audit party 4');
  await page.waitForLoadState('networkidle');
  expect(balances).toBe(0); // Reordering reads balances from the returned page.
  const initial = requests.length;
  await page.clock.fastForward(31_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  expect(requests).toHaveLength(initial);
  expect(balances).toBe(0);
});

test('Account draft and keyboard focus survive tab return without rereading the profile', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page, {
    '/api/account/profile': { profile: { userId: auditUserId, name: 'Synthetic account', phone: '+919999999999', email: null, version: 1, updatedAt: '2026-11-27T00:00:00Z' } },
  });
  await page.clock.install();
  await page.goto('/app/settings/account');
  const name = page.getByRole('textbox', { name: /NAME/ }).first();
  await expect(name).toHaveValue('Synthetic account');
  await name.fill('Unsaved account draft');
  await page.waitForLoadState('networkidle');
  const initial = requests.length;
  await page.clock.fastForward(31_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  expect(requests).toHaveLength(initial);
  await expect(name).toHaveValue('Unsaved account draft');
  await expect(name).toBeFocused();
  await expect(page.getByRole('button', { name: 'Save Changes', exact: true })).toBeEnabled();
});

test('permanent Sales read failures are not automatically retried, but explicit Retry works', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  let attempts = 0;
  await page.route('**/api/transactions?*', async route => {
    attempts++;
    await route.fulfill({ status: 403, json: { error: { code: 'forbidden', message: 'Synthetic denied read' } } });
  });
  await page.goto('/app/home/vouchers/sales_invoice');
  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(retry).toBeVisible();
  await page.waitForTimeout(1200);
  expect(attempts).toBe(1);
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => attempts).toBe(2);
  expect(requests.filter(request => request.path === '/api/account/me')).toHaveLength(3); // restore + two explicit read batches
});

test('Print Settings ignores stale tab-return events without losing its form', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.clock.install();
  await page.goto('/app/settings/print-settings');
  await expect.poll(() => requests.filter(request => request.path === '/api/businesses/current/item-settings').length).toBe(1);
  await page.waitForLoadState('networkidle');
  await page.getByRole('radio', { name: 'A4', exact: true }).check();
  const initial = requests.length;
  await page.clock.fastForward(31_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  expect(requests).toHaveLength(initial);
  await expect(page.getByRole('radio', { name: 'A4', exact: true })).toBeChecked();
});

test('godown creation applies the complete response without reloading the catalogue or locations', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.route('**/api/inventory/godowns', async route => {
    if (route.request().method() !== 'POST') { await route.fallback(); return; }
    requests.push({ path: '/api/inventory/godowns', method: 'POST' });
    const { name, address } = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { godown: { id: '01900000-0000-7000-8000-000000000009', name, address, version: 1, archived: false } } });
  });
  await page.goto('/app/home/items/godowns');
  await expect(page.getByRole('button', { name: 'Create Godown', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Create Godown', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add Godown', exact: true });
  await dialog.getByRole('textbox', { name: /Godown Name/ }).fill('Synthetic new godown');
  const before = requests.length;
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Synthetic new godown', exact: true })).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(requests.slice(before)).toEqual([
    { method: 'GET', path: '/api/account/me' }, { method: 'POST', path: '/api/inventory/godowns' },
  ]);
});

test('embedded Party definitions load only after opening Create Party and share one scope check', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto('/app/home/vouchers/sales_invoice/create');
  await expect(page.getByRole('heading', { name: 'Create Sales Invoice', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests.some(request => request.path.startsWith('/api/parties'))).toBe(false);
  await page.getByRole('button', { name: '+ Add Party', exact: true }).click();
  await expect(page.getByText('No parties found.', { exact: true })).toBeVisible();
  const before = requests.length;
  await page.getByRole('button', { name: '+ Create Party', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Create New Party', exact: true })).toBeVisible();
  await expect.poll(() => requests.filter(request => request.path === '/api/parties/custom-fields').length).toBe(1);
  await page.waitForLoadState('networkidle');
  expect(requests.slice(before).map(request => request.path).sort()).toEqual([
    '/api/account/me', '/api/parties/categories', '/api/parties/custom-fields',
  ]);
});

test('Party profile and private bank reads run concurrently under the scope lock', async ({ page }) => {
  const id = '01900000-0000-7000-8000-000000000003';
  const profile = partySchema.parse({
    id, businessId: auditBusinessId, name: 'Parallel editor party', phone: null, gstin: null,
    address: null, stateCode: null, openingEntry: null, version: 1,
    createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', archivedAt: null,
  });
  await mockWorkspaceRequests(page);
  let started = 0;
  let finish!: () => void;
  const bothStarted = new Promise<void>(resolve => { finish = resolve });
  for (const suffix of ['', '/bank-details']) {
    await page.route(`**/api/parties/${id}${suffix}`, async route => {
      if (++started === 2) finish();
      await bothStarted;
      await route.fulfill({ json: suffix ? { partyId: id, version: 1, details: null } : { party: profile } });
    });
  }
  await page.goto('/app/home/parties/' + id);
  await expect(page.getByRole('heading', { name: 'Parallel editor party', exact: true })).toBeVisible();
  expect(started).toBe(2);
});

test('plain Party edits reuse the save response and the next edit uses its new version', async ({ page }) => {
  const fixture = await mockEditableParty(page);
  await page.goto('/app/home/parties/' + fixture.id);
  await expect(page.getByRole('heading', { name: fixture.profile().name, exact: true })).toBeVisible();
  for (const email of ['first@example.test', 'second@example.test']) {
    await page.getByRole('button', { name: 'Actions for ' + fixture.profile().name, exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit Party', exact: true });
    await dialog.getByLabel('Email', { exact: true }).fill(email);
    await page.waitForLoadState('networkidle');
    const before = fixture.requests.length;
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    const refresh = fixture.requests.slice(before).filter(request => request.path !== '/api/account/me');
    expect(refresh.map(({method, path}) => method + ' ' + path).sort()).toEqual([
      'GET /api/parties',
      'GET /api/parties/summary',
      'PATCH /api/parties/' + fixture.id,
    ]);
  }
  expect(fixture.versions).toEqual([1, 2]);
});

test('Party Create Sales Invoice opens the ready screen with that party selected and survives reload', async ({ page }) => {
  const fixture = await mockEditableParty(page);
  await page.goto('/app/home/parties/' + fixture.id);
  const create = page.getByRole('region', { name: 'Party details', exact: true }).getByRole('button', { name: 'Create Sales Invoice', exact: true });
  await expect(create).toBeVisible();
  const more = page.getByRole('button', { name: 'More create actions for party', exact: true });
  const moreBounds = await more.boundingBox();
  expect(moreBounds!.width).toBeLessThanOrEqual(40);
  await more.click();
  await expect(page.getByRole('button', { name: 'Sales Invoice', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await create.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp('/sales_invoice/create\\?partyId=' + fixture.id));
  await expect(page.getByRole('heading', { name: 'Create Sales Invoice', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: fixture.profile().name, exact: true }).first()).toBeVisible();
  const before = fixture.requests.filter(request => request.path === '/api/parties/' + fixture.id).length;
  await page.reload();
  await expect(page.getByRole('heading', { name: fixture.profile().name, exact: true }).first()).toBeVisible();
  expect(fixture.requests.filter(request => request.path === '/api/parties/' + fixture.id)).toHaveLength(before + 1);
});

test('Party category creation uses the mutation response without reloading definitions', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.route('**/api/parties/categories', async route => {
    if (route.request().method() !== 'POST') { await route.fallback(); return; }
    requests.push({ method: 'POST', path: '/api/parties/categories' });
    const { id, name } = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { definition: { id, name, kind: 'category', businessId: auditBusinessId, version: 1, createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', archivedAt: null } } });
  });
  await page.goto('/app/home/parties/new');
  const dialog = page.getByRole('dialog', { name: 'Create New Party', exact: true });
  await expect(dialog).toBeVisible();
  await page.waitForLoadState('networkidle');
  await dialog.getByRole('button', { name: 'Show party categories', exact: true }).click();
  await page.getByRole('button', { name: 'Create Category', exact: true }).click();
  const category = page.getByRole('dialog', { name: 'Create Category', exact: true });
  await category.getByLabel('Category Name', { exact: true }).fill('New audit category');
  const before = requests.length;
  await category.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(category).toHaveCount(0);
  await expect(dialog.getByRole('combobox', { name: 'Party Category', exact: true })).toHaveValue('New audit category');
  expect(requests.slice(before)).toEqual([
    { method: 'GET', path: '/api/account/me' }, { method: 'POST', path: '/api/parties/categories' },
  ]);
});

test('cancelling a stale Create Item editor does not reload the invoice catalogue', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.clock.install();
  await page.goto('/app/home/vouchers/sales_invoice/create');
  await page.getByRole('button', { name: '+ Add Item', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Add Items to Bill', exact: true });
  await expect(picker.getByText('No items found.', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Create New Item', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Create New Item', exact: true });
  await expect(editor).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.clock.fastForward(31_000);
  const before = requests.length;
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(picker).toBeVisible();
  await page.waitForTimeout(300);
  expect(requests).toHaveLength(before);
});

test('saving two Party custom fields uses one scope check and their responses update the editor', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.route('**/api/parties/custom-fields', async route => {
    if (route.request().method() !== 'POST') { await route.fallback(); return; }
    requests.push({ method: 'POST', path: '/api/parties/custom-fields' });
    const { id, name } = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { definition: { id, name, kind: 'custom-field', businessId: auditBusinessId, version: 1, createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', archivedAt: null } } });
  });
  await page.goto('/app/home/parties/new');
  const dialog = page.getByRole('dialog', { name: 'Create New Party', exact: true });
  await dialog.getByRole('button', { name: 'Custom Fields', exact: true }).click();
  await dialog.getByRole('button', { name: 'Party Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Party Settings', exact: true });
  await page.waitForLoadState('networkidle');
  await settings.getByRole('button', { name: 'Create custom field', exact: true }).click();
  await settings.getByLabel('Field Name', { exact: true }).fill('First audit field');
  await settings.getByRole('button', { name: 'Add New Field', exact: true }).click();
  await settings.getByLabel('Field Name 2', { exact: true }).fill('Second audit field');
  const before = requests.length;
  await settings.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(settings).toHaveCount(0);
  await expect(dialog.getByLabel('First audit field', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Second audit field', { exact: true })).toBeVisible();
  expect(requests.slice(before)).toEqual([
    { method: 'GET', path: '/api/account/me' },
    { method: 'POST', path: '/api/parties/custom-fields' },
    { method: 'POST', path: '/api/parties/custom-fields' },
  ]);
});
