import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { randomInt, randomUUID } from 'node:crypto';
const password = 'Disposable browser test password';
const api = 'http://127.0.0.1:3105';
const control = 'http://127.0.0.1:3107';
const origin = 'http://127.0.0.1:3106';
const sessionKey = 'pos.web.session.v1';
const phone = () => `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
async function account(request: APIRequestContext) {
  const identity = phone();
  const challenge = await request.post(api + '/auth/register/otp/request', { data: { phone: identity } });
  expect(challenge.status()).toBe(202);
  const response = await request.post(`${api}/auth/register`, { data: { phone: identity, password, platform: 'web', code: '123456', business: { id: randomUUID(), name: 'Signup fixture shop' } } });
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
// Explicit fixtures for session-focused tests; product creation is tested separately.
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
  await expect(page.getByRole('button', { name: 'Switch business: ' + name, exact: true })).toBeVisible();
  return id;
}
async function logout(page: Page) {
  await page.goto('/app/settings/company');
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await expect(page).toHaveURL('/');
}

export { password,api,control,origin,sessionKey,phone,account,login,createShop,logout };
