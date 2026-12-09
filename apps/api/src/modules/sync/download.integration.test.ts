import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomInt } from 'node:crypto';
import { uuidv7 } from 'uuidv7';
import { eq, sql } from 'drizzle-orm';
import { createApiClient, ApiError, executeLocalWorkspace } from '@pos/api-client';
import { downloadManifestSchema, downloadPageSchema, localWorkspaceDataSchema, type DownloadManifest, type DownloadEntry } from '@pos/contracts';
import { createLegacyTestAccount } from '../auth/test-accounts.ts';

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
test('workspace downloads are consistent, resumable, complete and tenant/actor/device/role bound', { skip: !databaseUrl }, async t => {
  process.env.DATABASE_URL = databaseUrl!; process.env.NODE_ENV = 'test'; process.env.AUTH_METHOD = 'password';
  process.env.JWT_SECRET ??= 'download-tests-at-least-32-characters';
  const { createApp } = await import('../../app.ts');
  const { pool, closeDb } = await import('../../db/client.ts');
  const { withTenant } = await import('../../db/tenant.ts');
  const { signAccessToken } = await import('../auth/tokens.ts');
  const { parties } = await import('../../db/schema/parties.ts');
  const { devices } = await import('../../db/schema/businesses.ts');
  const { workspaceDownloads } = await import('../../db/schema/workspace-downloads.ts');
  const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await closeDb(); });
  const address = server.address(); assert.ok(address && typeof address === 'object'); const baseUrl = `http://127.0.0.1:${address.port}`;
  const client = (token: string | null) => createApiClient({ baseUrl, tokens: {
    getAccessToken: async () => token, getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  } });
  const account = await createLegacyTestAccount(baseUrl, `+91${randomInt(6_000_000_000, 9_999_999_999)}`, 'download synthetic password');
  const businessId = uuidv7(), otherBusiness = uuidv7(), deviceId = uuidv7(), otherDevice = uuidv7();
  const root = client(account.accessToken);
  for (const id of [businessId, otherBusiness]) await root.account.createBusiness({ id, name: 'Download synthetic business', stateCode: 29 });
  await withTenant(businessId, async tx => {
    await tx.insert(devices).values([{ id: deviceId, businessId, counterCode: 'C1', platform: 'windows' }, { id: otherDevice, businessId, counterCode: 'C2', platform: 'windows' }]);
    await tx.insert(parties).values(Array.from({ length: 205 }, (_, index) => ({ id: uuidv7(), businessId, name: `Old synthetic party ${index}`, bankDetails: {
      accountHolderName: 'Synthetic holder', accountNumber: '0000123456789', bankName: 'Synthetic bank', branchName: null, ifsc: 'TEST0000001', upiId: null,
    } })));
  });
  const token = await signAccessToken({ sub: account.userId, biz: businessId, did: deviceId, role: 'owner' });
  const owner = client(token);
  const request = (cursor: string | null = null) => ({ requestId: uuidv7(), cursor, formatVersion: 1 as const, includeItemProvenance:true as const });
  const capture = async (cursor: string | null = null) => owner.sync.startDownload(request(cursor));
  const allPages = async (manifest: DownloadManifest, api = owner) => {
    const entries: DownloadEntry[] = []; let offset: number | null = 0;
    do { const page = downloadPageSchema.parse(await api.sync.downloadPage(manifest.id, offset)); entries.push(...page.entries); offset = page.nextOffset; } while (offset !== null);
    assert.equal(entries.length, manifest.rowCount); return entries;
  };
  const denied = (status: number, code?: string) => (error: unknown) => error instanceof ApiError && error.status === status && (!code || error.code === code);
  let bootstrap: DownloadManifest;
  await t.test('multi-page capture is stable across writes and retries, including owner-only bank data', async () => {
    const input = request(); bootstrap = downloadManifestSchema.parse(await owner.sync.startDownload(input));
    assert.deepEqual(await owner.sync.startDownload(input), bootstrap);
    assert.ok(bootstrap.rowCount > 400); assert.equal(bootstrap.mode, 'bootstrap');
    const first = await owner.sync.downloadPage(bootstrap.id); assert.equal(first.nextOffset, 200);
    const party = first.entries.find(entry => entry.kind === 'record' && entry.record.entity === 'party'); assert.ok(party?.kind === 'record');
    await owner.parties.patch(party.record.recordId, { mutationId: uuidv7(), baseVersion: 1, changes: { name: 'New name after capture' } });
    assert.deepEqual(await owner.sync.downloadPage(bootstrap.id), first);
    const entries = await allPages(bootstrap);
    assert.equal(JSON.stringify(entries).includes('New name after capture'), false);
    assert.ok(JSON.stringify(entries).includes('0000123456789'));
    assert.ok(entries.some(entry => entry.kind === 'record' && entry.record.entity === 'item-settings' && entry.record.version === 0));
    assert.ok(entries.some(entry => entry.kind === 'record' && entry.record.entity === 'godown' && entry.record.recordId === 'main'));
    const concurrent = request();
    const outcomes = await Promise.allSettled([owner.sync.startDownload(concurrent), owner.sync.startDownload(concurrent)]);
    const retry = await owner.sync.startDownload(concurrent);
    for (const outcome of outcomes) {
      if (outcome.status === 'fulfilled') assert.deepEqual(outcome.value, retry);
      else assert.ok(denied(503, 'download_retry')(outcome.reason));
    }
  });
  await t.test('incremental refresh resolves private invalidation and preserves archive tombstones, then sends nothing when unchanged', async () => {
    const next = await capture(bootstrap.id); assert.equal(next.mode, 'incremental'); assert.ok(next.headSeq > bootstrap.headSeq);
    assert.deepEqual(new Set(next.datasets), new Set(['party', 'party-bank', 'ledger']));
    const entries = await allPages(next); assert.ok(JSON.stringify(entries).includes('New name after capture'));
    const selected = entries.find(entry => entry.kind === 'record' && entry.record.entity === 'party'); assert.ok(selected?.kind === 'record');
    await owner.parties.archive(selected.record.recordId, { mutationId: uuidv7(), baseVersion: selected.record.version });
    const archived = await capture(next.id); const archivedEntries = await allPages(archived);
    assert.ok(archivedEntries.some(entry => entry.kind === 'record' && entry.record.recordId === selected.record.recordId && 'archivedAt' in entry.record.value && entry.record.value.archivedAt !== null));
    const empty = await capture(archived.id); assert.equal(empty.rowCount, 0); assert.deepEqual(empty.datasets, []); await allPages(empty);
  });
  await t.test('old stock/opening/transaction/revision/allocation/reversal facts are complete and never replaced by balances', async () => {
    const party = (await owner.parties.create({ id: uuidv7(), mutationId: uuidv7(), name: 'Historical fixture', stateCode: 29,
      openingEntry: { id: uuidv7(), amountPaise: 10000, asOfDate: '2025-04-01' } })).party;
    const item = (await owner.items.create({ id: uuidv7(), name: 'Historical stock fixture' })).item;
    await owner.inventory.openingStock({ mutationId: uuidv7(), itemId: item.id, godownId: 'main', qtyMilli: 10000, date: '2025-04-01' });
    const sale = (await owner.transactions.create({ id: uuidv7(), mutationId: uuidv7(), number: 'INV/C1/2526/0001', kind: 'sale',
      partyId: party.id, date: '2025-05-01', supplyType: 'intra', dueDate: '2025-05-30',
      lines: [{ id: uuidv7(), itemId: item.id, qtyMilli: 1000, ratePaise: 10000, gstRateBp: 0 }],
    })).transaction;
    await owner.transactions.revise(sale.id, { id: uuidv7(), mutationId: uuidv7(), baseVersion: 1, effectiveDate: '2025-05-02', reason: 'Synthetic correction',
      invoice: { supplyType: 'intra', lines: [{ id: uuidv7(), itemId: item.id, qtyMilli: 2000, ratePaise: 10000, gstRateBp: 0 }] } });
    const payment = (await owner.transactions.createPayment({ id: uuidv7(), mutationId: uuidv7(), number: uuidv7(), kind: 'payment-in',
      partyId: party.id, date: '2025-05-03', payments: [{ amountPaise: 1000, mode: 'cash' }], allocations: [{ transactionId: sale.id, amountPaise: 1000 }],
    })).transaction;
    await owner.transactions.cancel(payment.id, { id: uuidv7(), mutationId: uuidv7(), date: '2025-05-04', reason: 'Synthetic cancellation' });
    const entries = await allPages(await capture());
    for (const entity of ['transaction', 'transaction-revision', 'transaction-cancellation', 'payment-allocation', 'legacy-invoice'])
      assert.ok(entries.some(entry => entry.kind === 'record' && entry.record.entity === entity), entity);
    assert.ok(entries.some(entry => entry.kind === 'stock' && entry.value.date === '2025-04-01'));
    assert.equal(entries.filter(entry => entry.kind === 'ledger' && entry.value.partyId === party.id && entry.value.source === 'party-opening').length, 1);
    const ledger = entries.filter(entry => entry.kind === 'ledger' && entry.value.partyId === party.id);
    assert.equal(ledger.reduce((total, entry) => total + (entry.kind === 'ledger' ? entry.value.amountPaise : 0), 0), (await owner.parties.balance(party.id)).balancePaise);
    assert.equal(JSON.stringify(ledger).includes('runningBalancePaise'), false);
    const data=localWorkspaceDataSchema.parse({records:entries.flatMap(row => row.kind === 'record' ? [row.record] : []),stock:entries.flatMap(row => row.kind === 'stock' ? [row.value] : []),ledger:entries.flatMap(row => row.kind === 'ledger' ? [row.value] : []),commands:[]});
    const local=(area:'parties'|'inventory'|'financials',operation:string,args:unknown[]=[]) => executeLocalWorkspace({area,operation,args,scope:{userId:account.userId,businessId},now:'2026-12-08T10:00:00.000Z',newId:uuidv7,read:()=>data,commit:()=>assert.fail('read must not write')});
    for (const asOfDate of ['2025-04-01','2025-05-01','2025-05-02','2025-05-03','2025-05-04','2026-12-08']) {
      assert.deepEqual(local('parties','summary',[{asOfDate}]),await owner.parties.summary({asOfDate}));
      assert.deepEqual(local('parties','balance',[party.id,{asOfDate}]),await owner.parties.balance(party.id,{asOfDate}));
      for (const direction of ['receivable','payable'] as const) {
        const report={asOfDate,direction,partyId:party.id,perPage:1};
        assert.deepEqual(local('financials','outstanding',[report]),await owner.reports.outstanding(report));
        assert.deepEqual(local('financials','ageing',[report]),await owner.reports.ageing(report));
      }
      for(const page of [1,2,3]) {
        const query={startDate:'2025-05-01',endDate:asOfDate,page,perPage:1};
        if(query.startDate<=query.endDate)
          assert.deepEqual(local('financials','ledger',[party.id,query]),await owner.parties.ledger(party.id,query));
      }
      const query={asOfDate,includeBalance:'true' as const,sortBy:'balance' as const,perPage:100};
      assert.deepEqual(local('parties','list',[query]),await owner.parties.list(query));
    }
    for(const sortBy of ['date','number','partyName','totalPaise','remainingPaise','dueDate'] as const)
      for(const sortDirection of ['asc','desc'] as const) {
        const query={partyId:party.id,sortBy,sortDirection,page:1,perPage:1};
        assert.deepEqual(local('financials','transactions',[query]),await owner.transactions.list(query));
      }
    assert.deepEqual(local('financials','transaction',[sale.id]),await owner.transactions.get(sale.id));
    assert.deepEqual(local('inventory','balances',[{itemId:item.id}]),await owner.inventory.balances({itemId:item.id}));
    assert.deepEqual(local('inventory','itemActivity',[item.id]),await owner.items.activity(item.id));
    assert.deepEqual(local('inventory','searchItems',[{includeSummary:'true'}]),await owner.inventory.searchItems({includeSummary:'true'}));
    assert.ok(data.records.some(row => row.entity === 'legacy-invoice' && 'itemIds' in row.value && row.value.itemIds?.includes(item.id)));
  });
  await t.test('foreign tenant, actor and device cannot retrieve a capture; malformed parameters never reach SQL', async () => {
    const foreign = client(await signAccessToken({ sub: account.userId, biz: otherBusiness, did: deviceId, role: 'owner' }));
    await assert.rejects(foreign.sync.downloadPage(bootstrap.id), denied(403));
    const sibling = client(await signAccessToken({ sub: account.userId, biz: businessId, did: otherDevice, role: 'owner' }));
    await assert.rejects(sibling.sync.downloadPage(bootstrap.id), denied(404));
    const stranger = await createLegacyTestAccount(baseUrl, `+91${randomInt(6_000_000_000, 9_999_999_999)}`, 'other synthetic download password');
    await pool.query("INSERT INTO memberships(id,user_id,business_id,role) VALUES($1,$2,$3,'owner')", [uuidv7(), stranger.userId, businessId]);
    const otherActor = client(await signAccessToken({ sub: stranger.userId, biz: businessId, did: deviceId, role: 'owner' }));
    await assert.rejects(otherActor.sync.downloadPage(bootstrap.id), denied(404));
    const hidden = await withTenant(otherBusiness, tx => tx.execute(sql`SELECT
      (SELECT count(*)::int FROM workspace_downloads) captures, (SELECT count(*)::int FROM workspace_download_rows) rows`));
    assert.deepEqual(hidden.rows[0], { captures: 0, rows: 0 });
    const protection = await pool.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname IN ('workspace_downloads','workspace_download_rows')");
    assert.equal(protection.rows.length, 2); assert.ok(protection.rows.every(row => row.relrowsecurity && row.relforcerowsecurity));
    await assert.rejects(client(null).sync.startDownload(request()), denied(401));
    await assert.rejects(owner.sync.downloadPage(bootstrap.id, 1), denied(400));
    const malformed = await fetch(baseUrl + '/sync/downloads', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...request(), businessId: otherBusiness }) });
    assert.equal(malformed.status, 400); assert.equal(malformed.headers.get('cache-control'), 'no-store');
    const noTenant = await pool.query('SELECT count(*)::int n FROM workspace_downloads'); assert.equal(noTenant.rows[0].n, 0);
  });
  await t.test('original capture shape remains compatible; provenance is opt-in and bound to replay/cursor identity', async () => {
    const input={requestId:uuidv7(),cursor:null,formatVersion:1 as const};
    const old=await owner.sync.startDownload(input);assert.equal('includeItemProvenance' in old,false);
    const entries=await allPages(old);
    assert.ok(entries.some(row=>row.kind === 'record' && row.record.entity === 'legacy-invoice'));
    for(const row of entries) if(row.kind === 'record' && row.record.entity === 'legacy-invoice') assert.equal('itemIds' in row.record.value,false);
    await assert.rejects(owner.sync.startDownload({...input,includeItemProvenance:true}),denied(409));
    await assert.rejects(owner.sync.startDownload({...request(old.id)}),denied(410,'download_cursor_expired'));
  });
  await t.test('expired pages and feed gaps demand resnapshot while cursor metadata outlives page data', async () => {
    const snapshot = await capture();
    await withTenant(businessId, tx => tx.update(workspaceDownloads).set({ expiresAt: new Date(0) }).where(eq(workspaceDownloads.id, snapshot.id)));
    await assert.rejects(owner.sync.downloadPage(snapshot.id), denied(410, 'download_expired'));
    assert.equal((await capture(snapshot.id)).mode, 'incremental');
    await withTenant(businessId, tx => tx.update(workspaceDownloads).set({ cursorExpiresAt: new Date(0) }).where(eq(workspaceDownloads.id, snapshot.id)));
    await assert.rejects(capture(snapshot.id), denied(410, 'download_cursor_expired'));
    const gap = await capture();
    await withTenant(businessId, tx => tx.execute(sql`UPDATE sync_counters SET seq=seq+1`));
    await assert.rejects(capture(gap.id), denied(410, 'download_cursor_expired'));
  });
  await t.test('live demotion blocks old private pages and read-only bootstrap has no bank values', async () => {
    await pool.query("UPDATE memberships SET role='staff' WHERE user_id=$1 AND business_id=$2", [account.userId, businessId]);
    await assert.rejects(owner.sync.downloadPage(bootstrap.id), denied(409, 'download_scope_changed'));
    const member = await capture(); assert.equal(member.role, 'staff');
    const entries = await allPages(member); assert.equal(JSON.stringify(entries).includes('0000123456789'), false);
    assert.equal(entries.some(entry => entry.kind === 'record' && entry.record.entity === 'party-bank'), false);
    await pool.query('UPDATE memberships SET session_version=session_version+1 WHERE user_id=$1 AND business_id=$2', [account.userId, businessId]);
    await assert.rejects(owner.sync.downloadPage(member.id), denied(403, 'membership_revoked'));
  });
});
