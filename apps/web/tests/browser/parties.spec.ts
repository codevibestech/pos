import { test, expect, type Page } from '@playwright/test';
import { account, login, createShop, logout, api, sessionKey } from './fixtures';
const path = '/app/home/parties';

test('returning to the Parties tab does not refetch stale list, categories or balances', async ({ page, request, context }) => {
  const headers = await setup(page, request);
  const response = await request.post(api + '/parties', { headers, data: {
    id: crypto.randomUUID(), mutationId: crypto.randomUUID(), name: 'Focus regression party',
  } });
  expect(response.status()).toBe(201);
  await page.clock.install();
  await page.goto(path);
  await expect(page.getByRole('row', { name: /Focus regression party/ })).toContainText('0.00');
  await page.waitForLoadState('networkidle');
  const reads: string[] = [];
  page.on('request', request => {
    if (request.method() === 'GET' && /\/api\/(parties|account\/me)(\/|\?|$)/.test(request.url())) reads.push(request.url());
  });
  const other = await context.newPage();
  await other.goto('about:blank');
  await other.bringToFront();
  await page.clock.fastForward(31_000);
  await page.bringToFront();
  // Exercise the visibility event even on headless platforms without native focus transitions.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  expect(reads).toEqual([]);
  await other.close();
});

async function setup(page: Page, request: Parameters<typeof account>[0]) {
  const identity = await account(request); await login(page, identity.phone); await createShop(page, 'Parties integration');
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  return { authorization: 'Bearer ' + session.accessToken };
}
test('parties create, edit and direct profile reload use real data without mock balances', async ({ page, request }) => {
  const headers = await setup(page, request); await page.goto(path);
  const balanceRequests: string[] = [];
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (/^\/api\/parties\/[^/]+\/balance$/.test(pathname)) balanceRequests.push(pathname);
  });
  await page.getByRole('button', { name: 'Create Party', exact: true }).click();
  const dialog = page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Create New Party',exact:true})});
  await dialog.locator('input[name="name"]').fill('Synthetic customer');
  await dialog.getByRole('textbox', { name: 'Opening Balance', exact: true }).fill('125.50');
  await dialog.getByLabel('As of Date', { exact: false }).fill('2024-02-29');
  await dialog.getByLabel('Email', { exact: true }).fill('party@example.test');
  await dialog.getByRole('button', { name: 'Credit Settings', exact: true }).click();
  await expect(dialog.getByRole('textbox', { name: 'Credit Limit', exact: true })).toHaveValue('');
  await dialog.getByRole('textbox', { name: 'Credit Period', exact: true }).fill('2');
  await dialog.getByRole('combobox', { name: 'Credit period unit' }).selectOption('weeks');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('row', { name: /Synthetic customer/ })).toContainText('125.50');
  const response = await request.get(api + '/parties', { headers }); expect(response.status()).toBe(200);
  const rows = (await response.json()).parties; expect(rows).toHaveLength(1);
  const profile = (await (await request.get(api + '/parties/' + rows[0].id, { headers })).json()).party;
  expect(profile.creditPeriodDays).toBe(14); expect(profile.creditLimitPaise).toBeNull();
  expect(profile.openingEntry).toMatchObject({ amountPaise: 12550, asOfDate: '2024-02-29' });
  await page.goto(path + '/' + profile.id);
  await expect(page.getByRole('heading', { name: 'Synthetic customer', exact: true })).toBeVisible();
  await expect(page.getByText('party@example.test', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Profile', exact: true })).toHaveAttribute('aria-selected', 'true');
  const sidebar = page.getByRole('complementary', { name: 'Business parties' });
  const selected = sidebar.getByRole('link', { name: /Synthetic customer/ });
  await expect(selected).toContainText('125.50');
  await expect(selected).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 390, height: 720 });
  await expect(sidebar.getByRole('textbox', { name: 'Search Party', exact: true })).toBeVisible();
  await expect(sidebar.getByRole('combobox', { name: 'Select party', exact: true })).toHaveValue(profile.id);
  await expect(selected).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 720 });
  expect(balanceRequests).toEqual([]);
  await page.getByRole('button', { name: 'Actions for Synthetic customer', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Edit Party',exact:true})});
  await edit.locator('input[name="name"]').fill('Updated customer');
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(edit).toHaveCount(0); await page.reload();
  await expect(page.getByRole('heading', { name: 'Updated customer', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Transactions', exact: true }).click();
  await expect(page.getByText('No transactions match this selection')).toBeVisible();
  await page.getByRole('tab', { name: 'Item Wise Report', exact: true }).click();
  await expect(page.getByText('Financial data is not connected to this view yet.')).toBeVisible();
});

test('party server search, pagination, archive and restore', async ({ page, request }) => {
  const headers = await setup(page, request);
  for (let index = 0; index < 26; index++) {
    const amountPaise = index === 0 ? 12550 : index === 25 ? -3400 : 0;
    const response = await request.post(api + '/parties', { headers, data: {
      id: crypto.randomUUID(), mutationId: crypto.randomUUID(), name: 'Party ' + String(index).padStart(2, '0'),
      ...(amountPaise === 0 ? {} : { openingEntry: { id: crypto.randomUUID(), amountPaise, asOfDate: '2024-02-29' } }),
    } });
    expect(response.status()).toBe(201);
  }
  const pagesRequested: string[] = [];
  const balanceRequests: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/api/parties' && url.searchParams.get('includeBalance') === 'true') {
      pagesRequested.push(url.searchParams.get('page') ?? '1');
    }
    if (/^\/api\/parties\/[^/]+\/balance$/.test(url.pathname)) balanceRequests.push(url.pathname);
  });
  await page.goto(path);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
  await expect(page.getByRole('row', { name: /Party 00/ }).getByRole('cell', { name: /To collect.*125\.50/i })).toBeVisible();
  await expect(page.getByRole('row', { name: /Party 01/ })).toContainText('0.00');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('row', { name: /Party 25/ }).getByRole('cell', { name: /To pay.*34\.00/i })).toBeVisible();
  expect(pagesRequested).toEqual(['1', '2']);
  expect(balanceRequests).toEqual([]);
  await page.getByRole('button', { name: 'Search parties', exact: true }).click();
  const filtered = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.ok() && url.pathname === '/api/parties' && url.searchParams.get('search') === 'Party 02';
  });
  await page.getByRole('textbox', { name: 'Search parties by name or mobile' }).fill('Party 02');
  await filtered;
  await expect(page.getByRole('row', { name: /^Open Party / })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Party 02', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Party 02', exact: true }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Archive Party?',exact:true})}).getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Party 02', exact: true })).toHaveCount(0);
  const archived = page.getByRole('checkbox', { name: 'Include archived' });
  await archived.click();
  await expect(archived).toBeChecked();
  await expect(page.getByRole('button', { name: 'Party 02', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Party 02', exact: true }).click(); await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await archived.click();
  await expect(archived).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Party 02', exact: true })).toBeVisible();
});

test('Save & New resets the party form and Enter saves the next party once', async ({ page, request }) => {
  const headers = await setup(page, request);
  await page.goto(path);
  await page.getByRole('button', { name: 'Create Party', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create New Party', exact: true });
  const name = dialog.getByLabel('Party Name');
  await name.fill('First party');
  await dialog.getByRole('button', { name: 'Save & New', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(name).toHaveValue('');
  await name.fill('Second party');
  await name.press('Enter');
  await expect(dialog).toHaveCount(0);

  const response = await request.get(api + '/parties', { headers });
  expect(response.status()).toBe(200);
  const { parties } = await response.json();
  expect(parties).toMatchObject([{ name: 'First party' }, { name: 'Second party' }]);
  expect(parties[0].id).not.toBe(parties[1].id);
});

test('party bank lost response retries without a duplicate profile', async ({ page, request }) => {
  const headers = await setup(page, request); await page.goto(path + '/new');
  const dialog = page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Create New Party',exact:true})});
  await dialog.locator('input[name="name"]').fill('Bank retry party');
  await dialog.getByRole('button',{name:'Party Bank Account',exact:true}).click();
  await dialog.locator('input[name="bankNumber"]').fill('123456789');
  await dialog.locator('input[name="bankConfirm"]').fill('123456789');
  let lost = false; const bodies: unknown[] = [];
  await page.route('**/api/parties/*/bank-details',async route=>{
    if(route.request().method() !== 'PATCH') { await route.continue(); return; }
    bodies.push(route.request().postDataJSON());
    if(!lost) { lost=true; await route.fetch(); await route.abort('failed'); } else await route.continue();
  });
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText(/Party profile saved. Bank details are not confirmed/).first()).toBeVisible();
  await expect(dialog.locator('input[name="bankNumber"]')).toBeDisabled();
  await dialog.getByRole('button',{name:'Save',exact:true}).click(); await expect(dialog).toHaveCount(0);
  expect(bodies).toHaveLength(2); expect(bodies[0]).toEqual(bodies[1]);
  const rows=(await (await request.get(api+'/parties',{headers})).json()).parties; expect(rows).toHaveLength(1);
  const bank=await request.get(api+'/parties/'+rows[0].id+'/bank-details',{headers}); expect((await bank.json()).details.accountNumber).toBe('123456789');
});

test('party categories, custom definitions and stable shipping defaults survive edit',async({page,request})=>{
  const headers=await setup(page,request);await page.goto(path+'/new');
  const dialog=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Create New Party',exact:true})});
  await dialog.locator('input[name="name"]').fill('Metadata party');
  await dialog.getByRole('button',{name:'Show party categories'}).click();await page.getByRole('button',{name:'Create Category',exact:true}).click();
  const category=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Create Category',exact:true})});
  await category.getByLabel('Category Name').fill('Wholesale');await category.getByRole('button',{name:'Add',exact:true}).click();await expect(category).toHaveCount(0);
  await dialog.getByRole('button',{name:'Custom Fields',exact:true}).click();await dialog.getByRole('button',{name:'Party Settings',exact:true}).click();
  const settings=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Party Settings',exact:true})});
  await settings.getByRole('button',{name:'Create custom field',exact:true}).click();await settings.getByLabel('Field Name',{exact:true}).fill('Reference');await settings.getByRole('button',{name:'Save',exact:true}).click();await expect(settings).toHaveCount(0);
  await dialog.getByLabel('Reference',{exact:true}).fill('Stable custom value');await dialog.getByRole('button',{name:'Save',exact:true}).click();await expect(dialog).toHaveCount(0);
  const rows=(await (await request.get(api+'/parties',{headers})).json()).parties;const id=rows[0].id;
  let profile=(await (await request.get(api+'/parties/'+id,{headers})).json()).party;
  expect(profile.categoryId).not.toBeNull();expect(profile.customValues[0].value).toBe('Stable custom value');
  const categoryFilter = page.getByRole('combobox', { name: 'Filter parties by category' });
  await categoryFilter.fill('Whole');
  const categoryMenu = page.getByRole('dialog', { name: 'Party categories', exact: true });
  await expect(categoryMenu.getByRole('button', { name: 'Create Category', exact: true })).toBeVisible();
  await expect(categoryMenu.getByRole('button', { name: 'Edit category Wholesale', exact: true })).toBeVisible();
  await categoryMenu.getByRole('button', { name: 'Wholesale', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('categoryId=' + profile.categoryId));
  await expect(categoryFilter).toHaveValue('Wholesale');
  const first=crypto.randomUUID(),second=crypto.randomUUID();
  const update=await request.patch(api+'/parties/'+id,{headers,data:{mutationId:crypto.randomUUID(),baseVersion:profile.version,changes:{shipping:{addresses:[{id:first,name:'First',address:'One',stateCode:29,city:null,pincode:null},{id:second,name:'Second',address:'Two',stateCode:27,city:null,pincode:null}],defaultAddressId:first}}}});expect(update.status()).toBe(200);
  await page.goto(path+'/'+id);await page.getByRole('button',{name:'Manage Shipping Addresses',exact:true}).click();
  const edit=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Edit Party',exact:true})});
  await edit.getByRole('radio',{name:'Default shipping address'}).nth(1).check();await edit.getByRole('button',{name:'Save',exact:true}).click();await expect(edit).toHaveCount(0);
  profile=(await (await request.get(api+'/parties/'+id,{headers})).json()).party;
  expect(profile.shipping.defaultAddressId).toBe(second);expect(profile.shipping.addresses.map((row:{id:string})=>row.id)).toEqual([first,second]);expect(profile.customValues[0].value).toBe('Stable custom value');
});

test('stale party edits preserve the draft and opening history blocks archive',async({page,request})=>{
  const headers=await setup(page,request), id=crypto.randomUUID();
  const created=await request.post(api+'/parties',{headers,data:{id,mutationId:crypto.randomUUID(),name:'Original party',openingEntry:{id:crypto.randomUUID(),amountPaise:100,asOfDate:'2026-11-01'}}});expect(created.status()).toBe(201);
  const profile=(await created.json()).party;
  await page.goto(path+'/'+id);await page.getByRole('button',{name:'Actions for Original party',exact:true}).click();await page.getByRole('button',{name:'Edit',exact:true}).click();
  const edit=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Edit Party',exact:true})});await edit.locator('input[name="name"]').fill('Local unsaved party');
  const remote=await request.patch(api+'/parties/'+id,{headers,data:{mutationId:crypto.randomUUID(),baseVersion:profile.version,changes:{name:'Remote party'}}});expect(remote.status()).toBe(200);
  await edit.getByRole('button',{name:'Save',exact:true}).click();await expect(page.locator('[role="alert"]').filter({hasText:/version|changed|conflict/i}).first()).toBeVisible();await expect(edit.locator('input[name="name"]')).toHaveValue('Local unsaved party');
  // Explicitly leave/discard the failed draft through the existing UI.
  await edit.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('button',{name:"Don't Save",exact:true}).click();
  await page.reload();await page.getByRole('button',{name:'Actions for Remote party',exact:true}).click();await page.getByRole('button',{name:'Archive',exact:true}).click();
  const confirm=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Archive Party?',exact:true})});await confirm.getByRole('button',{name:'Archive',exact:true}).click();
  await expect(confirm).toBeVisible();expect((await (await request.get(api+'/parties/'+id,{headers})).json()).party.archivedAt).toBeNull();
});

test('non-owner reads party profile without bank fetch or write controls',async({page,request})=>{
  const headers=await setup(page,request), member=await account(request), inviteId=crypto.randomUUID(), partyId=crypto.randomUUID();
  expect((await request.post(api+'/parties',{headers,data:{id:partyId,mutationId:crypto.randomUUID(),name:'Member visible'}})).status()).toBe(201);
  const invitation=await request.post(api+'/businesses/current/user-invitations',{headers,data:{id:inviteId,membershipId:crypto.randomUUID(),mutationId:crypto.randomUUID(),phone:member.phone,displayName:'Manager fixture',role:'manager'}});expect(invitation.status()).toBe(201);
  const accepted=await request.post(api+'/account/user-invitations/'+inviteId+'/accept',{headers:{authorization:'Bearer '+member.session.accessToken},data:{mutationId:crypto.randomUUID(),token:(await invitation.json()).delivery.token}});expect(accepted.status()).toBe(200);
  await logout(page);await login(page,member.phone);
  const switcher = page.getByRole('button', { name: /^Switch business:/ });
  if (await switcher.getAttribute('aria-label') !== 'Switch business: Parties integration') {
    await switcher.click();
    await page.getByRole('group', { name: 'Switch Business', exact: true })
      .getByRole('button', { name: 'Parties integration', exact: true }).click();
  }
  await expect(switcher).toHaveAccessibleName('Switch business: Parties integration');
  let banks=0;page.on('request',request=>{if(request.url().includes('/api/parties/')&&request.url().endsWith('/bank-details'))banks++});
  await page.goto(path);await expect(page.getByRole('button',{name:'Create Party',exact:true})).toBeDisabled();await page.goto(path+'/'+partyId);
  await expect(page.getByRole('heading',{name:'Member visible',exact:true})).toBeVisible();await expect(page.getByText('Bank details are visible to the business owner only.')).toBeVisible();expect(banks).toBe(0);
});

test('narrow Parties dialog keeps fields and save actions reachable',async({page,request})=>{
  await setup(page,request);await page.setViewportSize({width:360,height:520});await page.goto(path+'/new');
  const dialog=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Create New Party',exact:true})});
  await dialog.locator('input[name="name"]').fill('Narrow party');
  await dialog.getByRole('button',{name:'Party Bank Account',exact:true}).click();await dialog.locator('input[name="upi"]').scrollIntoViewIfNeeded();
  await expect(dialog.getByRole('button',{name:'Save',exact:true})).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/parties-mobile.png'});
});

test('party list failure is recoverable and never presented as an empty business',async({page,request})=>{
  await setup(page,request);let failing=true;
  await page.route('**/api/parties?*',async route=>{
    if(failing) await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'unavailable',message:'Party list temporarily unavailable'}})});
    else await route.continue();
  });
  await page.goto(path);await expect(page.getByRole('alert').filter({hasText:'Could not load parties.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'No parties yet',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Create Party',exact:true})).toBeDisabled();
  failing=false;await page.getByRole('button',{name:'Try again',exact:true}).click();await expect(page.getByRole('heading',{name:'No parties yet',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Create Party',exact:true})).toBeEnabled();
});

test('direct party navigation shows a skeleton before a confirmed missing record', async ({ page, request }) => {
  await setup(page, request);
  const partyId = crypto.randomUUID();
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**/api/parties/${partyId}`, async route => { await pending; await route.continue(); });
  try {
    await page.goto(`${path}/${partyId}`);
    await expect(page.getByRole('region', { name: 'Party details', exact: true })
      .getByRole('status').filter({ hasText: 'Loading party details' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to parties' })).toBeVisible();
    await expect(page.getByText('Party not found.', { exact: true })).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole('alert').filter({ hasText: 'Party not found.' })).toBeVisible();
});


test('party cards use business totals across pages and filters, recover on error and fit narrow screens', async ({page,request})=>{
  const headers=await setup(page,request);
  for(let index=0;index<26;index++) {
    const amountPaise=index===0?100000:index===25?-500000:0;
    const response=await request.post(api+'/parties',{headers,data:{id:crypto.randomUUID(),mutationId:crypto.randomUUID(),name:'Summary '+String(index).padStart(2,'0'),...(amountPaise?{openingEntry:{id:crypto.randomUUID(),amountPaise,asOfDate:'2026-01-01'}}:{})}});
    expect(response.status()).toBe(201);
  }
  await page.goto(path);
  const summary=page.getByLabel('Party summary',{exact:true});
  const all=summary.getByRole('button',{name:/All Parties/});
  const collect=summary.getByRole('button',{name:/To Collect/});
  const pay=summary.getByRole('button',{name:/To Pay/});
  await expect(all).toContainText('26');
  await expect(collect).toContainText('1,000.00');
  await expect(pay).toContainText('5,000.00');
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByRole('row',{name:/Summary 25/})).toBeVisible();
  await expect(collect).toContainText('1,000.00');
  await collect.click();
  await expect(page.getByRole('row',{name:/Summary 00/})).toBeVisible();
  await expect(page.getByRole('row',{name:/Summary 25/})).toHaveCount(0);
  await expect(pay).toContainText('5,000.00');
  await pay.click();
  await expect(page.getByRole('row',{name:/Summary 25/})).toBeVisible();
  await all.click();
  await page.getByRole('button',{name:'Balance',exact:true}).click();
  await expect(page.getByRole('row').nth(1)).toContainText('Summary 25');
  await page.getByRole('button',{name:'Balance',exact:true}).click();
  await expect(page.getByRole('row').nth(1)).toContainText('Summary 00');
  await page.getByRole('button',{name:'Search parties',exact:true}).click();
  await page.getByLabel('Search parties by name or mobile').fill('No matching party');
  await expect(page.getByRole('heading',{name:'No matching parties',exact:true})).toBeVisible();
  await expect(all).toContainText('26'); await expect(collect).toContainText('1,000.00');
  await page.setViewportSize({width:390,height:740});
  await expect(collect).toBeVisible(); await expect(pay).toBeVisible();
  await expect(page.getByRole('region',{name:'Parties table, scroll for more rows and columns'})).toBeVisible();
  await page.route('**/api/parties/summary*',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'database_unavailable',message:'Synthetic outage'}})}));
  await page.reload();
  await expect(page.getByText('Could not load business-wide party totals.',{exact:true})).toBeVisible();
  await expect(collect).toContainText('—');
  await page.unroute('**/api/parties/summary*');
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(collect).toContainText('1,000.00');
  await expect(pay).toContainText('5,000.00');
});
