import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createOnlineOrdersPreview, ONLINE_STORE_PREVIEW_STORAGE_KEY } from '@pos/ui/online-orders-preview';

async function fixture(page: Page, withOrder = false) {
  const entries = new Map<string, string>();
  const preview = createOnlineOrdersPreview({ getItem: key => entries.get(key) ?? null, setItem: (key, value) => { entries.set(key, value); } });
  const merchant = preview.merchant('demo', 'Address preview store');
  const { values } = await merchant.settings();
  const store = preview.storefront(values.slug);
  const item = (await store.catalogue()).items[0]!;
  const cart = { lines: [{ itemId: item.id, qtyMilli: 1000 }] };
  const challenge = await store.requestOtp('+919000000003');
  const { token } = await store.verifyOtp(challenge.challengeId, '123456');
  await store.saveProfile(token, randomUUID(), { name: 'Preview shopper', address: 'Sample road' });
  let orderId: string | undefined;
  if (withOrder) {
    const placed = await store.place(token, { id: randomUUID(), mutationId: randomUUID(), cart, expectedQuote: await store.quote(cart), payment: 'cash-on-delivery' });
    orderId = placed.order.id;
  }
  await page.addInitScript(({ snapshot, slug, token, cart, key }) => {
    if (!localStorage.getItem(key)) for (const [entry, value] of snapshot) localStorage.setItem(entry, value);
    sessionStorage.setItem('pos.store.session.v1:' + slug, token);
    localStorage.setItem('pos.store.cart.v1:' + slug, JSON.stringify(cart));
  }, { snapshot: [...entries], slug: values.slug, token, cart, key: ONLINE_STORE_PREVIEW_STORAGE_KEY });
  await page.context().route('**/api/**', route => route.fulfill({ json: { method: 'password', registrationEnabled: true } }));
  return { slug: values.slug, removeOrder: async () => {
    if (!orderId) throw new Error('No fixture order');
    await merchant.deleteOrder({ id: orderId, mutationId: randomUUID() });
    return entries.get(ONLINE_STORE_PREVIEW_STORAGE_KEY)!;
  } };
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 620 }]) {
  test(`delivery address validates and retains State with aligned buttons and inline captions at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const { slug } = await fixture(page);
    await page.goto('/preview/store/' + slug + '/cart');
    await page.getByRole('button', { name: 'Checkout', exact: true }).click();
    await page.locator('.store-address-option').getByRole('button', { name: 'Edit', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit Delivery Address', exact: true });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Save Details', exact: true }).click();
    await expect(dialog.getByText('Choose a state', { exact: true })).toBeVisible();
    const state = dialog.getByRole('combobox', { name: 'State', exact: true });
    await expect(state).toBeFocused();
    await state.selectOption('10');
    const nameHeight = await dialog.getByRole('textbox', { name: 'Your name', exact: true }).evaluate(input => input.getBoundingClientRect().height);
    const stateHeight = await state.evaluate(input => input.getBoundingClientRect().height);
    expect(nameHeight).toBe(stateHeight);
    const save = await dialog.getByRole('button', { name: 'Save Details', exact: true }).boundingBox();
    const cancel = await dialog.getByRole('button', { name: 'Cancel', exact: true }).boundingBox();
    expect(save && cancel && Math.abs(save.y - cancel.y) < 2).toBeTruthy();
    expect(save && cancel && save.x >= cancel.x + cancel.width).toBeTruthy();
    const captions = await dialog.locator('.outlined-field-caption').evaluateAll(labels => labels.map(label => {
      const rect = label.getBoundingClientRect();
      const star = label.querySelector('em')?.getBoundingClientRect();
      return !star || (star.top >= rect.top - 2 && star.bottom <= rect.bottom + 2);
    }));
    expect(captions.every(Boolean)).toBe(true);
    await page.screenshot({ path: info.outputPath('delivery-address.png') });
    await dialog.getByRole('button', { name: 'Save Details', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.store-address-option')).toContainText('Bihar');
    await page.locator('.store-address-option').getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(dialog.getByRole('combobox', { name: 'State', exact: true })).toHaveValue('10');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.goto('/preview/store/' + slug + '/account/profile');
    await expect(page.getByRole('combobox', { name: 'State', exact: true })).toHaveValue('10');
    await expect(page.locator('.store-profile-form .outlined-field-caption').first()).toHaveCSS('display', 'block');
    await page.screenshot({ path: info.outputPath('profile.png') });
  });
}

test('merchant deletion hides an open customer Past Orders row and details across tabs and reload', async ({ page, context }) => {
  const { slug, removeOrder } = await fixture(page, true);
  await page.goto('/preview/store/' + slug + '/account/past-orders');
  await page.getByRole('button', { name: 'Order Details', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Order details', exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.goto('/preview/store/' + slug);
  const deleted = await removeOrder();
  await other.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: ONLINE_STORE_PREVIEW_STORAGE_KEY, value: deleted });
  await expect(page.getByRole('dialog', { name: 'Order details', exact: true })).toHaveCount(0);
  await expect(page.getByText('No orders yet.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Order Details', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('No orders yet.', { exact: true })).toBeVisible();
  await other.close();
});
