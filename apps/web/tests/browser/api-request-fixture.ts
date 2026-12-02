import type { Page } from '@playwright/test';
import { defaultItemSettingsValues, partySchema, partyListEntrySchema } from '@pos/contracts';

export const auditUserId = '01900000-0000-7000-8000-000000000001';
export const auditBusinessId = '01900000-0000-7000-8000-000000000002';

/** All network responses in this fixture are synthetic; no backend is required. */
export async function mockWorkspaceRequests(page: Page, overrides: Record<string, unknown> = {}) {
  await page.addInitScript(({ businessId }) => localStorage.setItem('pos.web.session.v1', JSON.stringify({
    accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh-token-for-test', expiresIn: 3600,
    businessId, businesses: [{ id: businessId, name: 'Request policy fixture', role: 'owner' }],
    deviceId: null, counterCode: null,
  })), { businessId: auditBusinessId });
  const requests: { method: string; path: string }[] = [];
  const responses: Record<string, unknown> = {
    '/api/auth/config': { method: 'password', registrationEnabled: true },
    '/api/account/me': { userId: auditUserId, businessId: auditBusinessId, role: 'owner', deviceId: null },
    '/api/inventory/items': { items: [], lowStockCount: 0 },
    '/api/inventory/items/search': { items: [], totalCount: 0, page: 1, perPage: 25 },
    '/api/items/categories': { categories: [] },
    '/api/inventory/godowns': { godowns: [{ id: 'main', name: 'Main Godown', address: null, version: 1, archived: false }] },
    '/api/bank-accounts': { bankAccounts: [] },
    '/api/parties': { parties: [], totalCount: 0, page: 1, perPage: 25 },
    '/api/parties/summary': { scope: 'active-parties', asOfDate: '2026-11-27', totalParties: 0, toCollectPaise: 0, toPayPaise: 0, overdueReceivablePaise: 0, overduePayablePaise: 0 },
    '/api/parties/categories': { definitions: [], totalCount: 0, page: 1, perPage: 100 },
    '/api/parties/custom-fields': { definitions: [], totalCount: 0, page: 1, perPage: 100 },
    '/api/businesses/current/item-settings': { itemSettings: { businessId: auditBusinessId, version: 0, updatedAt: null, updatedByUserId: null, values: defaultItemSettingsValues() } },
    ...overrides,
  };
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    requests.push({ path, method });
    await route.fulfill({ status: Object.hasOwn(responses, path) ? 200 : 500, json: responses[path] ?? { error: { code: 'unexpected_fixture_request' } } });
  });
  return requests;
}

export async function mockEditableParty(page: Page) {
  const id = '01900000-0000-7000-8000-000000000003';
  let profile = partySchema.parse({
    id, businessId: auditBusinessId, name: 'Editable audit party', phone: null, gstin: null,
    address: null, stateCode: null, openingEntry: null, version: 1,
    createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', archivedAt: null,
  });
  const requests = await mockWorkspaceRequests(page);
  const versions: number[] = [];
  await page.route('**/api/parties?*', async route => {
    requests.push({ method: 'GET', path: '/api/parties' });
    await route.fulfill({ json: { parties: [partyListEntrySchema.strip().parse(profile)], totalCount: 1, page: 1, perPage: 25 } });
  });
  await page.route(`**/api/parties/${id}`, async route => {
    requests.push({ method: route.request().method(), path: '/api/parties/' + id });
    if (route.request().method() === 'PATCH') {
      const { baseVersion, changes } = route.request().postDataJSON();
      versions.push(baseVersion);
      if (baseVersion !== profile.version) { await route.fulfill({ status: 409, json: { error: { code: 'conflict' } } }); return; }
      profile = partySchema.parse({ ...profile, ...changes, version: profile.version + 1 });
    }
    await route.fulfill({ json: { party: profile } });
  });
  await page.route(`**/api/parties/${id}/bank-details`, async route => {
    requests.push({ method: 'GET', path: '/api/parties/' + id + '/bank-details' });
    await route.fulfill({ json: { partyId: id, version: profile.version, details: null } });
  });
  await page.route(`**/api/parties/${id}/balance`, async route => {
    requests.push({ method: 'GET', path: '/api/parties/' + id + '/balance' });
    await route.fulfill({ json: { partyId: id, asOfDate: '2026-11-27', balancePaise: 0, receivablePaise: 0, payablePaise: 0 } });
  });
  return { id, requests, versions, profile: () => profile };
}
