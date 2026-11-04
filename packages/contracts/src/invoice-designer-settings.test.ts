import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultInvoiceDesignerSettings, invoiceDesignerSettingsSchema } from './invoice-designer-settings.ts';

test('invoice defaults are valid and isolated between businesses', () => {
  const a = defaultInvoiceDesignerSettings(); const b = defaultInvoiceDesignerSettings();
  assert.equal(invoiceDesignerSettingsSchema.safeParse(a).success, true);
  a.fields[0]!.label = 'Changed';
  assert.equal(b.fields[0]!.label, 'Company name');
});
test('presentation changes preserve stable built-ins and reject malformed styles', () => {
  const defaults = defaultInvoiceDesignerSettings();
  assert.equal(invoiceDesignerSettingsSchema.safeParse({ ...defaults, fields: [...defaults.fields].reverse() }).success, true);
  for (const invalid of [
    { ...defaults, color: 'red' }, { ...defaults, textSize: NaN }, { ...defaults, margins: { ...defaults.margins, left: -1 } },
    { ...defaults, fields: defaults.fields.slice(1) },
    { ...defaults, fields: defaults.fields.map((f) => f.id === 'items.name' ? { ...f, visible: false } : f) },
  ]) assert.equal(invoiceDesignerSettingsSchema.safeParse(invalid).success, false);
});
test('custom fields allow Hindi labels but reject duplicate names, IDs and excessive counts', () => {
  const defaults = defaultInvoiceDesignerSettings();
  const custom = { id: 'custom:1', section: 'invoice' as const, label: 'ऑर्डर संदर्भ', custom: true, kind: 'text' as const, visible: true, style: null };
  assert.equal(invoiceDesignerSettingsSchema.safeParse({ ...defaults, fields: [...defaults.fields, custom] }).success, true);
  for (const entries of [
    [custom, { ...custom, id: 'custom:2' }], [custom, { ...custom, label: 'Other' }], [{ ...custom, label: ' ' }],
    Array.from({ length: 11 }, (_, index) => ({ ...custom, id: `c:${index}`, label: `Field ${index}` })),
  ]) assert.equal(invoiceDesignerSettingsSchema.safeParse({ ...defaults, fields: [...defaults.fields, ...entries] }).success, false);
});
