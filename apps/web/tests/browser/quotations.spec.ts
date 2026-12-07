import { test, expect, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { auditBusinessId, auditUserId, mockEditableParty, mockWorkspaceRequests } from './api-request-fixture';

const path = '/app/home/vouchers/quotation';

test('Quotation and Sales Invoice share the Bill To control and keyboard behavior', async ({ page }) => {
  const fixture = await mockEditableParty(page);
  const states = [];
  for (const [url, name] of [
    ['/app/home/vouchers/sales_invoice/create', 'Editable audit party'],
    [path + '/create', 'Sample Retail'],
  ] as const) {
    await page.goto(url);
    const billing = page.getByRole('tabpanel', { name: 'Edit Mode', exact: true }).locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Bill To', exact: true }) });
    const add = billing.getByRole('button', { name: '+ Add Party', exact: true });
    await expect(add).toBeVisible();
    states.push(await add.evaluate(element => {
      const { width, height } = element.getBoundingClientRect();
      return { width, height, borderStyle: getComputedStyle(element).borderStyle };
    }));
    await add.click();
    const search = billing.getByRole('textbox', { name: 'Search party by name or number', exact: true });
    await expect(search).toBeFocused();
    await expect(search).toHaveCSS('border-top-width', '0px');
    await search.press('Escape');
    await expect(add).toBeFocused();

    await add.click();
    await search.fill(name);
    const results = billing.getByRole('group', { name: 'Party search results', exact: true });
    const result = results.getByRole('button', { name: name + ' Balance unavailable', exact: true });
    await expect(result).toBeVisible();
    await expect(results.getByRole('button', { name: '+ Create Party', exact: true })).toBeVisible();
    await search.press('ArrowDown');
    await expect(result).toBeFocused();
    await result.press('Enter');
    await expect(billing.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(billing.getByRole('button', { name: 'Change Party', exact: true })).toBeFocused();

    await billing.getByRole('button', { name: 'Billing settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Quick Settings', exact: true });
    await expect(settings.getByRole('tab', { name: 'Party Details', exact: true })).toHaveAttribute('aria-selected', 'true');
    await settings.getByRole('button', { name: 'Cancel', exact: true }).click();
  }
  expect(states[0]).toEqual(states[1]);
  expect(states[0]?.borderStyle).toBe('dashed');
  expect(fixture.requests.filter(request => request.method !== 'GET')).toEqual([]);
});

async function expectCentered(dialog: Locator) {
  await expect(dialog).toBeVisible();
  const offset = await dialog.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return Math.max(Math.abs(2 * x + width - innerWidth), Math.abs(2 * y + height - innerHeight));
  });
  expect(offset).toBeLessThanOrEqual(2);
}

async function expectCompactActions(menu: Locator) {
  const edit = menu.getByRole('button', { name: 'Edit', exact: true });
  await expect(edit).toBeVisible();
  const icon = (await edit.locator('svg').boundingBox())!;
  const label = (await edit.getByText('Edit', { exact: true }).boundingBox())!;
  expect(label.x).toBeGreaterThan(icon.x + icon.width);
  expect(Math.abs(label.y + label.height / 2 - icon.y - icon.height / 2)).toBeLessThanOrEqual(1);
  expect(await menu.evaluate(element => element.scrollHeight)).toBe(await menu.evaluate(element => element.clientHeight));
  await expect(menu.getByRole('button', { name: 'Delete', exact: true })).toBeInViewport();
}

test('quotation list Quick Settings stays on the list and saves defaults for new quotations', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto(path);
  const gear = page.getByRole('button', { name: 'Quick quotation settings', exact: true });
  const quick = page.getByRole('dialog', { name: 'Quick Settings', exact: true });
  await gear.click();
  await expect(page).toHaveURL(path);
  await expectCentered(quick);
  await expect(quick.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await quick.getByRole('tab', { name: 'Invoice Details' }).press('ArrowDown');
  await expect(quick.getByRole('tab', { name: 'Party Details' })).toHaveAttribute('aria-selected', 'true');
  await quick.getByRole('checkbox', { name: 'Show Party Phone on Quotation' }).uncheck();
  await quick.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('dialog', { name: 'Do you want to save your changes?' }).getByRole('button', { name: "Don't Save" }).click();
  await expect(gear).toBeFocused();

  await page.setViewportSize({ width: 390, height: 480 });
  await gear.click();
  await expectCentered(quick);
  await expect(quick.getByRole('combobox', { name: 'Industry Type' })).toHaveValue('electronics');
  await quick.getByRole('combobox', { name: 'Industry Type' }).selectOption('furniture');
  await quick.getByRole('switch', { name: 'Quotation Prefix & Sequence Number' }).check();
  await quick.getByRole('textbox', { name: 'Quotation Prefix', exact: true }).fill('EST-');
  const sequence = quick.getByRole('textbox', { name: 'Sequence Number', exact: true });
  await sequence.fill('0');
  await quick.getByRole('checkbox', { name: 'Challan No.', exact: true }).check();
  await quick.getByRole('tab', { name: 'Party Details' }).click();
  const showPhone = quick.getByRole('checkbox', { name: 'Show Party Phone on Quotation' });
  await expect(showPhone).toBeChecked();
  await showPhone.uncheck();
  await quick.getByRole('button', { name: 'Add New Field', exact: true }).click();
  await quick.getByRole('textbox', { name: 'Party Custom Field Name 1', exact: true }).fill('Dispatch Contact');
  await quick.getByRole('tab', { name: 'Item Table Details' }).click();
  await expect(quick.getByRole('switch', { name: 'Price History', exact: true })).toBeDisabled();
  await expect(quick.getByRole('switch', { name: 'Restrict sales of out-of-stock items', exact: true })).toHaveCount(0);
  await expect(quick.getByRole('checkbox', { name: 'Quantity', exact: true })).toBeDisabled();
  await quick.getByRole('checkbox', { name: 'Batch No.', exact: true }).uncheck();
  await quick.getByRole('button', { name: 'Add New Field', exact: true }).click();
  await quick.getByRole('textbox', { name: 'Item Custom Field Name 1', exact: true }).fill('Shelf Code');
  const save = quick.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(sequence).toBeFocused();
  await expect(quick.getByText('Enter a sequence greater than zero.')).toBeVisible();
  await sequence.fill('42');
  await save.click();
  await expect(quick).toHaveCount(0);
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('link', { name: 'View quotation Q-0001' })).toBeVisible();
  await gear.click();
  await expect(quick.getByRole('combobox', { name: 'Industry Type' })).toHaveValue('furniture');
  await expect(quick.getByRole('checkbox', { name: 'Challan No.', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Create Quotation', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Quotation No.', exact: true })).toHaveValue('EST-0042');
  await expect(page.getByRole('textbox', { name: 'Challan No.', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Batch No.', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Shelf Code', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Quick quotation settings', exact: true }).click();
  await quick.getByRole('tab', { name: 'Party Details' }).click();
  await expect(showPhone).not.toBeChecked();
  await expect(quick.getByRole('textbox', { name: 'Party Custom Field Name 1', exact: true })).toHaveValue('Dispatch Contact');
  await quick.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: '+ Add Party', exact: true }).click();
  await page.getByRole('button', { name: '+ Create Party', exact: true }).click();
  const party = page.getByRole('dialog', { name: 'Create New Party', exact: true });
  await party.getByRole('button', { name: 'Custom Fields', exact: true }).click();
  await expect(party.getByRole('textbox', { name: 'Dispatch Contact', exact: true })).toBeVisible();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

test('manual quotation navigation, validation, editing and conversion remain inside the demo', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Quotation / Estimate', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'View quotation Q-0001' })).toBeVisible();
  const create = page.getByRole('button', { name: 'Create Quotation', exact: true });
  await create.click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Choose a party.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Exit', exact: true }).click();
  await expect(create).toBeVisible();

  await page.getByRole('button', { name: 'Search quotations' }).click();
  await page.getByRole('searchbox', { name: 'Search Quotation', exact: true }).fill('unmatched');
  await expect(page.getByText('No quotations match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Close search' }).click();
  await page.getByRole('button', { name: 'Actions for quotation Q-0001' }).click();
  await expectCompactActions(page.locator('.action-menu-options:popover-open'));
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Quotation No.' })).toHaveValue('Q-0002');
  await page.getByRole('textbox', { name: 'Quotation No.' }).fill('Q-0001');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('This quotation number already exists.', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Quotation No.' }).fill('Q-0002');
  await page.getByRole('tab', { name: 'Edit Mode' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Preview Mode' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Quotation / Estimate', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Edit Mode' }).click();
  await page.getByRole('button', { name: 'Add Notes', exact: true }).click();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Deliver in two weeks');
  const saveNew = page.getByRole('button', { name: 'Save & New', exact: true });
  await saveNew.evaluate(button => { button.click(); button.click(); button.click(); });
  await expect(page.getByRole('textbox', { name: 'Quotation No.' })).toHaveValue('Q-0003');
  await page.getByRole('link', { name: 'Exit', exact: true }).click();
  await page.getByRole('row').filter({ has: page.getByRole('link', { name: 'View quotation Q-0002' }) }).click();
  const documentPreview = page.getByRole('region', { name: 'Document preview' });
  await expect(documentPreview.getByText('Deliver in two weeks', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Actions for quotation Q-0002' }).click();
  await expectCompactActions(page.locator('.action-menu-options:popover-open'));
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Updated demo note');
  await page.getByRole('link', { name: 'Exit', exact: true }).click();
  await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
  await expect(documentPreview.getByText('Updated demo note', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for quotation Q-0002' }).click();
  await page.getByRole('button', { name: 'Edit History', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Version 2.0' })).toBeChecked();
  await page.getByRole('radio', { name: 'Version 1.0' }).check();
  await expect(documentPreview.getByText('Deliver in two weeks', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  const convert = page.getByRole('button', { name: 'Convert to Invoice', exact: true });
  await convert.click();
  await expect(page.getByRole('heading', { name: 'Create Sales Invoice', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Sales Invoice No.', exact: true })).toHaveValue('DEMO-0001');
  await expect(page.getByText('Sample billing address', { exact: true })).toBeVisible();
  await expect(page.getByText('Sample warehouse', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Payment Terms (Days)', exact: true })).toHaveValue('30');
  await page.getByRole('button', { name: 'Quick Settings', exact: true }).click();
  const invoiceSettings = page.getByRole('dialog', { name: 'Quick Settings', exact: true });
  await expect(invoiceSettings.getByRole('textbox', { name: 'Invoice Number', exact: true })).toHaveValue('DEMO-0001');
  await invoiceSettings.getByRole('button', { name: 'Cancel', exact: true }).click();
  const rate = page.getByRole('textbox', { name: 'Rate (₹) for A5 Notebook', exact: true });
  await expect(rate).toHaveValue('150.00');
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue('Updated demo note');
  await rate.fill('190.25');
  await page.getByRole('link', { name: 'Exit', exact: true }).click();
  await page.getByRole('button', { name: "Don't Save", exact: true }).click();
  await expect(convert).toBeVisible();
  await convert.click();
  await expect(rate).toHaveValue('150.00');
  await rate.fill('190.25');
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Converted invoice note');
  await page.getByRole('tab', { name: 'Preview Mode', exact: true }).click();
  await expect(page.getByRole('tabpanel', { name: 'Preview Mode' }).getByRole('heading', { name: 'Sales Invoice', exact: true })).toBeVisible();
  const saveInvoice = page.getByRole('button', { name: 'Save', exact: true });
  await saveInvoice.evaluate(button => { button.click(); button.click(); });
  await expect(page.getByRole('heading', { name: 'Demo Sales Invoice #DEMO-0001' })).toBeVisible();
  await expect(documentPreview.getByText('Converted invoice note', { exact: true })).toBeVisible();
  await expect(documentPreview.getByText('₹190.25', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(documentPreview.getByText('Updated demo note', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Demo Invoice' })).toBeVisible();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('link', { name: 'View quotation Q-0002' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Quotation status' }).selectOption('closed');
  await expect(page.getByRole('link', { name: 'View quotation Q-0002' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Quotation status' }).selectOption('open');
  await page.getByRole('link', { name: 'View quotation Q-0001' }).click();
  await convert.click();
  await expect(page.getByRole('textbox', { name: 'Sales Invoice No.', exact: true })).toHaveValue('DEMO-0002');
  await saveNew.click();
  await expect(page).toHaveURL('/app/home/vouchers/sales_invoice/create');
  await expect(page.getByRole('button', { name: '+ Add Party', exact: true })).toBeVisible();
  expect(requests.filter(({ method }) => ['POST', 'PATCH', 'DELETE', 'PUT'].includes(method))).toEqual([]);
});

test('create on a narrow viewport, edit exact prices, print and delete', async ({ page }) => {
  const requests = await mockWorkspaceRequests(page);
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Quotation / Estimate', exact: true })).toBeVisible();
  await page.keyboard.press('Alt+q');
  await expect(page.getByRole('heading', { name: 'Create Quotation / Estimate' })).toBeVisible();
  await page.getByRole('button', { name: '+ Add Party', exact: true }).click();
  await page.getByRole('button', { name: '+ Create Party', exact: true }).click();
  const party = page.getByRole('dialog', { name: 'Create New Party', exact: true });
  await expectCentered(party);
  await party.getByRole('textbox', { name: 'Party Name', exact: true }).fill('Demo customer');
  await party.getByRole('textbox', { name: 'Mobile Number', exact: true }).fill('0000000292');
  await party.getByRole('textbox', { name: 'Email', exact: true }).fill('quote@example.test');
  await party.getByRole('button', { name: 'Address', exact: true }).click();
  await party.getByRole('textbox', { name: 'Billing Address', exact: true }).fill('Sample billing address');
  await party.getByRole('textbox', { name: 'City', exact: true }).fill('Sample city');
  await party.getByRole('button', { name: 'Credit Settings', exact: true }).click();
  await party.getByRole('textbox', { name: 'Credit Period', exact: true }).fill('2');
  await party.getByRole('combobox', { name: 'Credit period unit' }).selectOption('weeks');
  await party.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByLabel('Validity Date', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Valid For (Days)', exact: true })).toHaveValue('14');
  await expect(page.getByText('Sample billing address, Sample city', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Edit Party', exact: true }).click();
  const editParty = page.getByRole('dialog', { name: 'Edit Party', exact: true });
  await expect(editParty.getByRole('textbox', { name: 'Email', exact: true })).toHaveValue('quote@example.test');
  await editParty.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
  await page.getByRole('textbox', { name: 'Valid For (Days)', exact: true }).fill('');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Enter a valid number of days from 0 to 9999.', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Valid For (Days)', exact: true }).fill('14');
  await page.getByRole('button', { name: '+ Add Item', exact: true }).click();
  const pickerSearch = page.getByRole('textbox', { name: 'Search items', exact: true });
  const searchFrame = page.locator('label.invoice-picker-search');
  await expect(pickerSearch).toBeFocused();
  await expect(pickerSearch).toHaveCSS('border-top-width', '0px');
  await expect(pickerSearch).toHaveCSS('outline-style', 'none');
  await expect(pickerSearch).toHaveCSS('box-shadow', 'none');
  await expect(searchFrame).toHaveCSS('border-top-width', '1px');
  const focusedFrameColor = await searchFrame.evaluate(frame => getComputedStyle(frame).borderTopColor);
  await page.keyboard.press('Tab');
  await expect(pickerSearch).not.toBeFocused();
  await expect(searchFrame).not.toHaveCSS('border-top-color', focusedFrameColor);
  await page.keyboard.press('Shift+Tab');
  await expect(pickerSearch).toBeFocused();
  await expect(searchFrame).toHaveCSS('border-top-color', focusedFrameColor);
  await page.getByRole('button', { name: 'Create New Item', exact: true }).click();
  const newItem = page.getByRole('dialog', { name: 'Create Demo Item' });
  await newItem.getByRole('textbox', { name: 'Item Name', exact: true }).fill('Demo Packing');
  await newItem.getByRole('textbox', { name: 'Item Code / Barcode', exact: true }).fill('QTEST');
  await newItem.getByRole('textbox', { name: 'Sale Price (₹)', exact: true }).fill('0');
  await newItem.getByRole('button', { name: 'Save Item', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Set quantity for Demo Packing' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel [ESC]', exact: true }).click();
  await page.getByRole('button', { name: 'Scan Barcode', exact: true }).click();
  const itemSearch = page.getByRole('textbox', { name: 'Search items', exact: true });
  await itemSearch.fill('Q1001');
  await itemSearch.press('Enter');
  await page.getByRole('dialog', { name: 'Quantity: A5 Notebook' }).getByRole('textbox', { name: 'Quantity' }).fill('1.25');
  await page.getByRole('dialog', { name: 'Quantity: A5 Notebook' }).getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Quotation [F7]' }).click();
  await page.getByRole('textbox', { name: 'Rate (₹) for A5 Notebook', exact: true }).fill('100.00');
  await page.getByRole('button', { name: 'Add Additional Charges' }).click();
  await page.getByRole('textbox', { name: 'Charge name 1' }).fill('Packing');
  await page.getByRole('textbox', { name: 'Charge amount (₹) 1' }).fill('10');
  const roundOff = page.getByRole('checkbox', { name: 'Auto Round Off', exact: true });
  const manualRoundOff = page.getByRole('textbox', { name: 'Round Off Amount (₹)', exact: true });
  await manualRoundOff.fill('0.25');
  await roundOff.check();
  await expect(manualRoundOff).toHaveCount(0);
  await roundOff.uncheck();
  await expect(manualRoundOff).toHaveValue('0.25');
  await manualRoundOff.fill('0');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Quotation / Estimate #Q-0002' })).toBeVisible();
  const preview = page.getByRole('region', { name: 'Document preview' });
  await expect(preview).toContainText('Demo customer');
  await expect(preview).toContainText('₹157.50');
  const savedFile = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
  const download = await savedFile;
  expect(download.suggestedFilename()).toBe('Quotation-Q-0002.pdf');
  const downloadedBytes = await readFile((await download.path())!);
  expect(downloadedBytes.subarray(0, 4).toString()).toBe('%PDF');
  await download.saveAs(test.info().outputPath('quotation.pdf'));
  await page.evaluate(() => { window.print = () => { document.body.dataset.printInvoked = 'yes'; }; });
  await page.getByRole('button', { name: 'Other print options', exact: true }).click();
  await page.getByRole('button', { name: 'Print Thermal (80 mm)', exact: true }).click();
  await expect(page.locator('.quotation-print-portal')).toHaveAttribute('data-print-mode', 'thermal');
  await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-print-invoked', 'yes');
  await page.emulateMedia({ media: 'print' });
  await expect(preview).toBeHidden();
  await expect(page.locator('.quotation-print-portal')).toBeVisible();
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'Actions for quotation Q-0002' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog', { name: 'Delete quotation?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('link', { name: 'View quotation Q-0002' })).toHaveCount(0);
});

test('reference editor fields survive edit and appear on the saved quotation', async ({ page }) => {
  const bankId = '01900000-0000-7000-8000-000000000031';
  const bank = {
    id: bankId, businessId: auditBusinessId, updatedByUserId: auditUserId,
    name: 'Test Bank', upiId: 'sample@bank', archivedAt: null, openingEntry: null, version: 1,
    createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
    details: { accountNumber: '0000000001', ifsc: 'TEST0000001', accountHolderName: 'Test holder', bankName: 'Test Bank', branchName: 'Test branch' },
  };
  const requests = await mockWorkspaceRequests(page, {
    '/api/bank-accounts': { bankAccounts: [bank] },
    ['/api/bank-accounts/' + bankId + '/payment-qr']: { paymentQr: {
      bankAccountId: bank.id, accountVersion: 1, upiId: 'sample@bank', payeeName: 'Test Bank',
      upiUri: 'upi://pay?pa=sample%40bank', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', verification: 'unverified',
    } },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(path);
  await page.getByRole('link', { name: 'View quotation Q-0001' }).click();
  await page.getByRole('button', { name: 'Actions for quotation Q-0001' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Update Quotation / Estimate' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Batch No.' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Batch No. for A5 Notebook' }).fill('LOT-DEMO-1');
  await page.getByLabel('Mfg Date for A5 Notebook').fill('2026-10-01');
  await page.getByLabel('Exp. Date for A5 Notebook').fill('2027-10-01');
  await page.getByRole('button', { name: 'Find HSN for A5 Notebook' }).click();
  await page.getByRole('textbox', { name: 'Search by HSN Code or Item Name' }).fill('4820');
  await page.getByRole('button', { name: 'A5 Notebook 4820' }).click();
  await page.getByRole('textbox', { name: 'Amount (₹) for A5 Notebook' }).fill('177.00');
  await expect(page.getByRole('textbox', { name: 'Rate (₹) for A5 Notebook' })).toHaveValue('75.00');
  await page.getByRole('textbox', { name: 'Discount for A5 Notebook (%)' }).fill('10');
  await expect(page.getByRole('textbox', { name: 'Discount for A5 Notebook (₹)' })).not.toHaveValue('');
  await page.getByRole('button', { name: 'Change Shipping Address', exact: true }).click();
  const shipping = page.getByRole('dialog', { name: 'Change Shipping Address' });
  await shipping.getByRole('textbox', { name: 'Shipping Address', exact: true }).fill('Sample receiving dock');
  await shipping.getByRole('button', { name: 'Use Shipping Address', exact: true }).click();
  await page.getByRole('button', { name: 'Quick quotation settings' }).click();
  await page.getByRole('button', { name: 'Add New Field' }).click();
  await page.getByRole('textbox', { name: 'Custom Field Name 1' }).fill('PO Number');
  await page.getByRole('tab', { name: 'Item Table Details' }).click();
  await page.getByRole('checkbox', { name: 'Exp. Date' }).uncheck();
  await page.getByRole('button', { name: 'Add New Field', exact: true }).click();
  await page.getByRole('textbox', { name: 'Item Custom Field Name 1', exact: true }).fill('Storage Bin');
  await page.getByRole('button', { name: 'Apply to Quotation' }).click();
  await page.getByRole('textbox', { name: 'PO Number', exact: true }).fill('TEST-PO-22');
  await page.getByRole('textbox', { name: 'Storage Bin for A5 Notebook', exact: true }).fill('Bin A-2');
  await expect(page.getByRole('columnheader', { name: 'Exp. Date' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add Bank Account' }).click();
  await page.getByRole('dialog', { name: 'Select Bank Account' }).getByRole('button', { name: 'Save [F7]' }).click();
  await page.getByRole('button', { name: 'Add Payment QR' }).click();
  await page.getByRole('dialog', { name: 'Select Payment QR Code' }).getByRole('button', { name: 'Save [F7]' }).click();
  const addSignature = page.getByRole('button', { name: 'Add Signature', exact: true });
  await addSignature.click();
  const signature = page.getByRole('dialog', { name: 'Signature', exact: true });
  await expectCentered(signature);
  await page.keyboard.press('Escape');
  await expect(signature).toHaveCount(0);
  await expect(addSignature).toBeFocused();
  await page.setViewportSize({ width: 390, height: 480 });
  await addSignature.click();
  await expectCentered(signature);
  await signature.getByRole('button', { name: 'Show Empty Signature Box' }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  const terms = Array.from({ length: 75 }, (_, index) => 'Sample term ' + (index + 1) + ': confirm before delivery.').join('\n');
  await page.getByRole('textbox', { name: 'Terms & Conditions', exact: true }).fill(terms);
  await page.getByRole('button', { name: 'Update Quotation', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Document preview' });
  for (const text of ['LOT-DEMO-1', 'Sample receiving dock', 'TEST-PO-22', 'Test holder', 'Authorized Signature', 'Bin A-2']) {
    await expect(preview.getByText(text, { exact: text !== 'Test holder' })).toBeVisible();
  }
  await expect(preview.getByRole('img', { name: 'UPI payment QR' })).toBeVisible();
  await expect(preview.getByRole('columnheader', { name: 'Exp. Date' })).toHaveCount(0);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async (text: string) => { document.body.dataset.copiedQuotation = text; } },
  }));
  await page.getByRole('button', { name: 'Share quotation', exact: true }).click();
  await page.getByRole('button', { name: 'Copy quotation text', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-copied-quotation', /Demo Quotation #Q-0001/);
  const savedFile = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
  await (await savedFile).saveAs(test.info().outputPath('extended-quotation.pdf'));
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});
