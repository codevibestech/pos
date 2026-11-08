import { test, expect, chromium } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomInt, randomUUID } from 'node:crypto';

const password = 'Disposable browser test password';
const api = 'http://127.0.0.1:3105';
const control = 'http://127.0.0.1:3107';
const origin = 'http://127.0.0.1:3106';
const sessionKey = 'pos.web.session.v1';
const phone = () => `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
async function account(request: APIRequestContext) {
  const identity = phone();
  const challenge = await request.post(`${api}/auth/register/otp/request`, { data: { phone: identity } });
  expect(challenge.status()).toBe(202);
  const response = await request.post(`${api}/auth/register`, { data: {
    phone: identity, password, platform: 'web', code: '123456', business: { id: randomUUID(), name: 'Signup fixture shop' },
  } });
  expect(response.status()).toBe(201);
  return { phone: identity, session: await response.json() };
}
async function login(page: Page, identity: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await page.getByLabel('Mobile number').fill(identity);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('dialog', { name: 'Login', exact: true }).getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/(settings\/company|dashboard)/);
}
// Explicit disposable fixture provisioning; product creation is deferred by the user.
async function createShop(page: Page, name: string) {
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  const id = randomUUID();
  const created = await page.request.post(api + '/account/businesses', {
    headers: { authorization: 'Bearer ' + session.accessToken }, data: { id, name, stateCode: 29 },
  });
  expect(created.status()).toBe(201);
  const selected = await page.request.post(api + '/auth/switch-business', { data: { refreshToken: session.refreshToken, businessId: id, platform: 'web' } });
  expect(selected.status()).toBe(200);
  const next = await selected.json();
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, JSON.stringify(value)); }, { key: sessionKey, value: next });
  await page.goto('/app/dashboard');
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first()).toHaveValue(id);
  return id;
}
async function logout(page: Page) {
  await page.goto('/app/settings/company');
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
}

test('password signup, original creation modal and deferred form integration', async ({ page }) => {
  await page.goto('/create-account');
  await page.getByLabel('Mobile number').fill(phone());
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByLabel('Confirm password').fill('different');
  await page.getByLabel('Business name', { exact: true }).fill('Browser signup shop');
  await page.getByRole('button', { name: 'Request code', exact: true }).click();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Request code', exact: true }).click();
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await page.goto('/app/settings/company');
  let creates = 0;
  page.on('request', outgoing => { if (outgoing.method() === 'POST' && outgoing.url().endsWith('/account/businesses')) creates++; });
  await page.getByRole('button', { name: 'Create new business', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Create Business', exact: true });
  await expect(modal).toBeVisible();
  await expect(modal.getByText(/creation form integration is pending/)).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(modal.getByLabel('State / territory')).toHaveCount(0);
  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(creates).toBe(0);
  await page.goto('/app/dashboard');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first().locator('option:checked')).toHaveText('Browser signup shop');
  await page.goto('/app/settings/users');
  await expect(page.getByText('demo-admin', { exact: true })).toHaveCount(0);
  await page.goto('/app/settings/company');
  await expect(page.getByRole('button', { name: 'Create new business', exact: true })).toBeEnabled();
  await expect(page.getByText(/module layouts only/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await logout(page);
  await expect(page).toHaveURL(origin + '/');
});

test('auth discard confirmation never submits and Escape/Stay retain the draft', async ({ page }) => {
  let submissions = 0;
  page.on('request', request => { if (/\/auth\/(login|register)$/.test(request.url())) submissions++; });
  await page.goto('/');
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await page.getByLabel('Mobile number').fill(phone());
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Discard sign-in details?' })).toBeVisible();
  await page.getByRole('button', { name: 'Stay', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Discard sign-in details?' })).toHaveCount(0);
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue(password);
  await page.getByRole('link', { name: 'Create a development account' }).click();
  await page.getByRole('button', { name: 'Discard and leave' }).click();
  await expect(page).toHaveURL(/\/create-account/);
  expect(submissions).toBe(0);
});

test('sidebar switching respects dirty settings Escape and discard', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  const first = await createShop(page, 'First selection shop');
  await createShop(page, 'Second selection shop');
  await page.goto('/app/settings/company');
  const name = page.getByRole('textbox', { name: 'Business Name *', exact: true });
  await name.fill('Unsaved name');
  await page.getByRole('combobox', { name: 'Switch business' }).first().selectOption(first);
  await expect(page.getByRole('dialog', { name: 'Do you want to save your changes?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(name).toHaveValue('Unsaved name');
  await page.getByRole('combobox', { name: 'Switch business' }).first().selectOption(first);
  await page.getByRole('button', { name: "Don't Save", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first()).toHaveValue(first);
});

test('failed sidebar switch preserves current context and allows retry', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  const first = await createShop(page, 'Retry first shop');
  const second = await createShop(page, 'Retry second shop');
  await page.route('**/api/auth/switch-business', route => route.fulfill({ status: 403, json: { error: { code: 'forbidden', message: 'Access unavailable' } } }));
  await page.getByRole('combobox', { name: 'Switch business' }).first().selectOption(first);
  await expect(page.getByText('Access unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first()).toHaveValue(second);
  await page.unroute('**/api/auth/switch-business');
  await page.getByRole('combobox', { name: 'Switch business' }).first().selectOption(first);
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first()).toHaveValue(first);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first()).toHaveValue(first);
});

test('rapid sidebar selection rotates once and disables further selection while pending', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  const first = await createShop(page, 'Rapid first shop');
  await createShop(page, 'Rapid second shop');
  let count = 0;
  let release: () => void = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/auth/switch-business', async route => { count++; await held; await route.continue(); });
  const dropdown = page.getByRole('combobox', { name: 'Switch business' }).first();
  await dropdown.evaluate((element, id) => {
    for (let n = 0; n < 3; n++) { (element as HTMLSelectElement).value = id; element.dispatchEvent(new Event('change', { bubbles: true })); }
  }, first);
  await expect(page.getByText('Switching business…', { exact: true })).toBeVisible();
  await expect(dropdown).toBeDisabled();
  expect(count).toBe(1);
  release();
  await expect(dropdown).toHaveValue(first);
  await expect(dropdown).toBeEnabled();
  expect(count).toBe(1);
});

test('narrow sidebar provides keyboard-accessible business selection', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  const first = await createShop(page, 'Narrow first shop');
  await createShop(page, 'Narrow second shop');
  await page.setViewportSize({ width: 360, height: 520 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const dropdown = page.getByRole('dialog', { name: 'Navigation', exact: true }).getByRole('combobox', { name: 'Switch business' });
  await dropdown.focus();
  const direction = await dropdown.evaluate((element, target) => {
    const select = element as HTMLSelectElement;
    return Array.from(select.options).findIndex(option => option.value === target) < select.selectedIndex ? 'ArrowUp' : 'ArrowDown';
  }, first);
  await dropdown.press(direction);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).businessId, sessionKey)).toBe(first);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('browser Back cannot discard a pending explicit login request', async ({ page, request }) => {
  const identity = await account(request);
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign up for free', exact: true }).first().click();
  await page.getByRole('link', { name: '← Back to login', exact: true }).click();
  let release: () => void = () => {};
  let arrived: () => void = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const requested = new Promise<void>(resolve => { arrived = resolve; });
  await page.route('**/api/auth/login', async route => { arrived(); await held; await route.continue(); });
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await page.getByLabel('Mobile number').fill(identity.phone);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('dialog', { name: 'Login', exact: true }).getByRole('button', { name: 'Login', exact: true }).click();
  await requested;
  await page.evaluate(() => history.back());
  await expect(page.getByRole('dialog', { name: 'Discard sign-in details?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discard and leave' })).toBeDisabled();
  await page.getByRole('button', { name: 'Stay', exact: true }).click();
  release();
  await expect(page).toHaveURL(/\/app\/dashboard/);
});

test('two tabs serialize expired-session refresh and propagate logout', async ({ page, context, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  await createShop(page, 'Two tab shop');
  const second = await context.newPage();
  await second.goto('/app/dashboard');
  await expect(second.getByRole('combobox', { name: 'Switch business' }).first().locator('option:checked')).toHaveText('Two tab shop');
  await page.evaluate(key => {
    const value = JSON.parse(localStorage.getItem(key)!);
    value.accessToken = 'expired-for-browser-test';
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event('pos-session-change'));
  }, sessionKey);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).accessToken !== 'expired-for-browser-test', sessionKey)).toBe(true);
  await Promise.all([page.reload(), second.reload()]);
  await expect(page.getByRole('combobox', { name: 'Switch business' }).first().locator('option:checked')).toHaveText('Two tab shop');
  await expect(second.getByRole('combobox', { name: 'Switch business' }).first().locator('option:checked')).toHaveText('Two tab shop');
  await logout(page);
  await expect(second).toHaveURL(origin + '/');
});

test('closing a page during rotation requires fresh login without reusing its consumed token', async ({ page, context, request }) => {
  await request.post(`${control}/__test/reset-rotations`);
  const identity = await account(request);
  await login(page, identity.phone);
  await createShop(page, 'Interrupted rotation shop');
  await request.post(`${control}/__test/hold-rotation`);
  await page.evaluate(key => {
    const value = JSON.parse(localStorage.getItem(key)!); value.accessToken = 'expired-for-interruption-test';
    localStorage.setItem(key, JSON.stringify(value));
  }, sessionKey);
  void page.reload().catch(() => {});
  await expect.poll(async () => (await (await request.get(`${control}/__test/rotation-held`)).json()).ready).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('pos.web.rotation.v1'))).not.toBeNull();
  await page.close();
  const recovered = await context.newPage();
  let repeatedRotations = 0;
  recovered.on('request', outgoing => { if (outgoing.url().endsWith('/api/auth/refresh')) repeatedRotations++; });
  await recovered.goto('/app/dashboard');
  await expect(recovered).toHaveURL(origin + '/');
  expect(await recovered.evaluate(key => localStorage.getItem(key), sessionKey)).toBeNull();
  expect(repeatedRotations).toBe(0);
  const counts = await (await request.get(`${control}/__test/rotations`)).json();
  expect(counts).toEqual({ calls: 1, unique: 1 });
  const rotated = await (await request.post(`${control}/__test/take-held-rotation`)).json();
  const fresh = await request.post(`${api}/auth/refresh`, { data: { refreshToken: rotated.refreshToken } });
  if (fresh.status() !== 200) throw new Error(`Fresh descendant rejected: ${JSON.stringify(await fresh.json())}`);
});

test('persistent browser profile survives closing and relaunching the browser', async ({ request }, info) => {
  const identity = await account(request);
  const profile = info.outputPath('profile');
  let context = await chromium.launchPersistentContext(profile, { headless: true, baseURL: origin });
  try {
    const page = await context.newPage();
    await login(page, identity.phone);
    await createShop(page, 'Restarted browser shop');
    await context.close();
    context = await chromium.launchPersistentContext(profile, { headless: true, baseURL: origin });
    const restored = await context.newPage();
    await restored.goto('/app/dashboard');
    await expect(restored.getByRole('combobox', { name: 'Switch business' }).first().locator('option:checked')).toHaveText('Restarted browser shop');
  } finally { await context.close(); }
});

test('denied storage gives a recoverable error while the public landing remains available', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } }); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await expect(page.getByText(/Allow site storage and try again/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
});

test('offline config does not blank landing and retry restores the form', async ({ page }) => {
  await page.route('**/api/auth/config', route => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await page.unroute('**/api/auth/config');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByLabel('Mobile number')).toBeVisible();
});

test('OTP UI uses real-shaped requests, focuses code and shows a resend countdown', async ({ page }) => {
  await page.route('**/api/auth/config', route => route.fulfill({ json: { method: 'otp', registrationEnabled: false } }));
  await page.route('**/api/auth/otp/request', route => route.fulfill({ status: 202, json: { sent: true } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await page.getByLabel('Mobile number').fill(phone());
  await page.getByRole('button', { name: 'Request code', exact: true }).click();
  await expect(page.getByLabel('Verification code')).toBeFocused();
  await expect(page.getByRole('button', { name: /Resend in \d+s/ })).toBeDisabled();
  await expect(page.getByText('123456', { exact: true })).toHaveCount(0);
});

test('narrow and short viewport keeps auth fields and actions reachable', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await page.getByLabel('Mobile number').fill(phone());
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  const submit = page.getByRole('dialog', { name: 'Login', exact: true }).getByRole('button', { name: 'Login', exact: true });
  await submit.scrollIntoViewIfNeeded();
  await submit.click();
  await expect(page.getByText('Invalid phone number or password', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('narrow-auth.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});


