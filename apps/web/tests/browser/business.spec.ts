import { test,expect,type Page } from '@playwright/test';
import { account,login,createShop,logout,api,sessionKey } from './fixtures';
async function current(page:Page){
 const session=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),sessionKey);
 const result=await page.request.get(api+'/businesses/current',{headers:{authorization:'Bearer '+session.accessToken}});
 expect(result.status()).toBe(200);return (await result.json()).business;
}
async function creation(page:Page,name:string){
 await page.getByRole('button',{name:'Create new business',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Create Business',exact:true});
 await modal.getByPlaceholder('Enter business name').fill(name);
 await modal.getByRole('combobox',{name:'Incorporation Type'}).click();
 await page.getByRole('listbox',{name:'Incorporation Type',exact:true}).getByRole('option',{name:'Sole Proprietorship',exact:true}).click();
 await modal.getByRole('combobox',{name:'Business Type',exact:true}).selectOption('retailer');
 return modal;
}
test('real profile load, GST validation, guarded save, optional clearing and UUID details survive reload',async({page,request})=>{
 const identity=await account(request);await login(page,identity.phone);await createShop(page,'Profile integration shop');
 await page.goto('/app/settings/company');
 await expect(page.getByPlaceholder('Enter business name')).toHaveValue('Profile integration shop');
 await expect(page.getByRole('radio',{name:'No',exact:true})).not.toBeChecked();
 let patches=0;page.on('request',r=>{if(r.method()==='PATCH'&&r.url().endsWith('/api/businesses/current'))patches++});
 await page.getByPlaceholder('Enter City').fill('Pune');
 await page.getByRole('button',{name:'Save Changes',exact:true}).click();
 await expect(page.getByText('Choose Yes or No for GST registration.')).toBeVisible();expect(patches).toBe(0);
 await page.getByRole('radio',{name:'No',exact:true}).check();
 await page.getByPlaceholder('Enter company e-mail').fill('not-email');await page.getByPlaceholder('Enter City').focus();
 await expect(page.getByText('Invalid email',{exact:true})).toBeVisible();
 await page.getByPlaceholder('Enter company e-mail').fill('shop@example.test');
 await page.getByLabel('Business detail value',{exact:true}).fill('https://example.test');
 await page.getByRole('button',{name:'Add',exact:true}).click();
 const save=page.getByRole('button',{name:'Save Changes',exact:true});
 await save.evaluate(button=>{for(let n=0;n<3;n++)(button as HTMLButtonElement).click()});
 await expect(page.getByText('Business details saved.',{exact:true})).toBeVisible();expect(patches).toBe(1);
 await page.reload();await expect(page.getByPlaceholder('Enter City')).toHaveValue('Pune');
 const saved=await current(page);expect(saved.gstRegistered).toBe(false);expect(saved.customFields[0].id).toMatch(/^[0-9a-f-]{36}$/);expect(saved.customFields[0].value).toBe('https://example.test');
 await page.getByPlaceholder('Enter company e-mail').fill('');await save.click();
 await expect.poll(async()=>(await current(page)).email).toBeNull();
 await expect(page.getByRole('button',{name:'Close Financial Year',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:/Delete Business/})).toBeDisabled();
});

test('business image pickers preserve the native trigger and allow reselecting the same file', async ({ page, request }) => {
  const identity = await account(request);
  await login(page, identity.phone);
  await page.goto('/app/settings/company');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#00703a';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  const image = { name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') };
  const logo = page.getByLabel('Upload business logo', { exact: true });
  await expect(logo).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp');

  const [first] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Add business logo', exact: true }).click(),
  ]);
  await first.setFiles(image);
  await expect(page.getByRole('img', { name: 'Business logo preview', exact: true })).toBeVisible();
  await expect(logo).toHaveValue('');

  await logo.evaluate((input) => {
    input.addEventListener('change', () => input.setAttribute('data-file-reselected', 'true'), { once: true });
  });
  const [again] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Edit business logo', exact: true }).click(),
  ]);
  await again.setFiles(image);
  await expect(logo).toHaveAttribute('data-file-reselected', 'true');
  await expect(logo).toHaveValue('');

  const [signature] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.business-signature').click(),
  ]);
  await signature.setFiles(image);
  await expect(page.getByRole('img', { name: 'Signature preview', exact: true })).toBeVisible();
  await expect(page.getByLabel('Upload signature', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Remove signature', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Signature preview', exact: true })).toHaveCount(0);
});
test('stale profile save preserves the draft until explicit discard and reload',async({page,request})=>{
 const identity=await account(request);await login(page,identity.phone);await createShop(page,'Conflict profile');await page.goto('/app/settings/company');
 await page.getByPlaceholder('Enter City').fill('Unsaved city');await page.getByRole('radio',{name:'No',exact:true}).check();
 const session=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),sessionKey);
 const before=await current(page);
 const remote=await page.request.patch(api+'/businesses/current',{headers:{authorization:'Bearer '+session.accessToken},data:{mutationId:crypto.randomUUID(),baseVersion:before.version,changes:{city:'Remote city'}}});expect(remote.status()).toBe(200);
 await page.getByRole('button',{name:'Save Changes',exact:true}).click();
 await expect(page.getByText(/The business changed on the server/)).toBeVisible();await expect(page.getByPlaceholder('Enter City')).toHaveValue('Unsaved city');
 await page.getByRole('button',{name:'Discard draft and reload',exact:true}).click();await expect(page.getByPlaceholder('Enter City')).toHaveValue('Remote city');
});
test('additional business creation preserves selected business and saves classification once',async({page,request})=>{
 const identity=await account(request);await login(page,identity.phone);const original=await createShop(page,'Original business');const originalSession=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),sessionKey);await page.goto('/app/settings/company');
 let creates=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/account/businesses')){creates++;expect(r.postDataJSON()).not.toHaveProperty('stateCode')}});
 const modal=await creation(page,'Additional business');
 await modal.getByRole('button',{name:'Save',exact:true}).evaluate(button=>{for(let n=0;n<3;n++)(button as HTMLButtonElement).click()});
 await expect(modal).toHaveCount(0);expect(creates).toBe(1);await expect.poll(async()=>(await current(page)).id).toBe(original);
 const restored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),sessionKey);expect(restored.deviceId).toBe(originalSession.deviceId);expect(restored.counterCode).toBe(originalSession.counterCode);
 await page.getByRole('button', { name: /^Switch business:/ }).click();
 await page.getByRole('group', { name: 'Switch Business', exact: true }).getByRole('button', { name: 'Additional business', exact: true }).click();
 await expect(page.getByRole('button', { name: /^Switch business:/ })).toHaveAccessibleName('Switch business: Additional business');
 const created=await current(page);expect(created.stateCode).toBeNull();expect(created.registrationType).toBe('sole-proprietorship');expect(created.businessTypes).toEqual(['retailer']);
});
test('lost classification response retains checkpoint and reopens the same draft for classification-only retry',async({page,request})=>{
 const identity=await account(request);await login(page,identity.phone);const original=await createShop(page,'Recovery original');await page.goto('/app/settings/company');
 let creates=0,patches=0;const bodies:unknown[]=[];
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/account/businesses'))creates++});
 await page.route('**/api/businesses/current',async route=>{
  if(route.request().method()!=='PATCH'){await route.continue();return}
  patches++;bodies.push(route.request().postDataJSON());
  if(patches===1){await route.fetch();await route.abort('failed')}else await route.continue();
 });
 const modal=await creation(page,'Retained creation');await modal.getByRole('button',{name:'Save',exact:true}).click();
 await expect(modal.getByRole('button',{name:'Save',exact:true})).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('pos.web.business-creation.v1')!).created)).toBe(true);
 await expect.poll(async()=>(await current(page)).id).toBe(original);
 await modal.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('button',{name:"Don't Save",exact:true}).click();
 await page.getByRole('button',{name:'Create new business',exact:true}).click();await expect(modal.getByPlaceholder('Enter business name')).toHaveValue('Retained creation');
 await modal.getByRole('button',{name:'Save',exact:true}).click();await expect(modal).toHaveCount(0);
 expect(creates).toBe(1);expect(patches).toBe(2);expect(bodies[0]).toEqual(bodies[1]);
 expect(await page.evaluate(()=>localStorage.getItem('pos.web.business-creation.v1'))).toBeNull();
});
test('narrow Manage Business modal keeps fields and Save reachable',async({page,request},info)=>{
 const identity=await account(request);await login(page,identity.phone);await page.setViewportSize({width:360,height:520});
 await page.goto('/app/settings/company');
 const modal=await creation(page,'Narrow business');const save=modal.getByRole('button',{name:'Save',exact:true});await save.scrollIntoViewIfNeeded();await expect(save).toBeInViewport();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('business-mobile.png')});
 await save.click();await expect(modal).toHaveCount(0);
});

test('non-owner sees the real profile but cannot edit or submit it',async({page,request})=>{
 const owner=await account(request),member=await account(request);
 await login(page,owner.phone);await createShop(page,'Read-only shop');
 const session=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),sessionKey);
 const id=crypto.randomUUID();
 const invitation=await page.request.post(api+'/businesses/current/user-invitations',{headers:{authorization:'Bearer '+session.accessToken},data:{id,membershipId:crypto.randomUUID(),mutationId:crypto.randomUUID(),phone:member.phone,displayName:'Disposable manager',role:'manager'}});
 expect(invitation.status()).toBe(201);const data=await invitation.json();
 const accepted=await request.post(api+'/account/user-invitations/'+id+'/accept',{headers:{authorization:'Bearer '+member.session.accessToken},data:{mutationId:crypto.randomUUID(),token:data.delivery.token}});expect(accepted.status()).toBe(200);
 await logout(page);await login(page,member.phone);
 const switcher=page.getByRole('button',{name:/^Switch business:/});
 await switcher.click();
 await page.getByRole('group',{name:'Switch Business',exact:true}).getByRole('button',{name:'Read-only shop',exact:true}).click();
 await expect(switcher).toHaveAccessibleName('Switch business: Read-only shop');
 await page.goto('/app/settings/company');
 await expect(page.getByPlaceholder('Enter business name')).toHaveValue('Read-only shop');await expect(page.getByPlaceholder('Enter business name')).toBeDisabled();
 await expect(page.getByRole('button',{name:'Save Changes',exact:true})).toBeDisabled();
 await expect(page.getByText('Only the current business owner can edit these details.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Create new business',exact:true})).toBeEnabled();
});
test('lost profile response replays the same mutation and increments the version once',async({page,request})=>{
 const identity=await account(request);await login(page,identity.phone);await createShop(page,'Profile retry shop');await page.goto('/app/settings/company');
 const before=await current(page);await page.getByPlaceholder('Enter City').fill('Saved once');await page.getByRole('radio',{name:'No',exact:true}).check();
 let attempts=0;const bodies:unknown[]=[];
 await page.route('**/api/businesses/current',async route=>{
  if(route.request().method()!=='PATCH'){await route.continue();return}
  bodies.push(route.request().postDataJSON());attempts++;
  if(attempts===1){await route.fetch();await route.abort('failed')}else await route.continue();
 });
 const save=page.getByRole('button',{name:'Save Changes',exact:true});await save.click();await expect(save).toBeEnabled();await expect.poll(()=>attempts).toBe(1);
 await save.click();await expect(page.getByText('Business details saved.',{exact:true})).toBeVisible();
 expect(attempts).toBe(2);expect(bodies[0]).toEqual(bodies[1]);expect((await current(page)).version).toBe(before.version+1);
});
