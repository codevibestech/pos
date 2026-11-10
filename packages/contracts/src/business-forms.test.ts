import test from 'node:test';
import assert from 'node:assert/strict';
import { businessProfileSchema, businessProfileForm, businessEditFormSchema, businessCreationDraftSchema } from './index.ts';
const baseline = businessProfileSchema.parse({ id: '01900000-0000-7000-8000-000000000001', name: 'Saved shop', phone: null, email: null, billingAddress: null, stateCode: null, pincode: null, city: null, gstRegistered: null, gstin: null, panNumber: null, businessTypes: [], industryType: null, registrationType: null, customFields: [], version: 1, updatedAt: '2026-11-06T00:00:00Z', updatedByUserId: null });
test('unknown GST is not silently No; explicit choice is required without inventing a state', () => {
  const form = businessProfileForm(baseline);
  assert.equal(form.draft.gst, '');
  assert.equal(form.draft.state, '');
  assert.equal(businessEditFormSchema.safeParse({ baseline, ...form }).success, false);
  assert.deepEqual(businessEditFormSchema.parse({ baseline, ...form, draft: { ...form.draft, gst: 'no', city: 'Pune' } }), { gstRegistered: false, city: 'Pune' });
});
test('GST No clears GSTIN atomically, known state cannot be cleared, legacy untouched values survive', () => {
  const known = { ...baseline, stateCode: 29, gstRegistered: true, gstin: '29ABCDE1234F1Z5', industryType: 'legacy-industry' };
  const form = businessProfileForm(known);
  assert.deepEqual(businessEditFormSchema.parse({ baseline: known, ...form, draft: { ...form.draft, gst: 'no' } }), { gstRegistered: false, gstin: null });
  assert.equal(businessEditFormSchema.safeParse({ baseline: known, ...form, draft: { ...form.draft, state: '' } }).success, false);
  assert.deepEqual(businessEditFormSchema.parse({ baseline: known, ...form, draft: { ...form.draft, city: 'Delhi' } }), { city: 'Delhi' });
});
test('profile validation reuses wire limits and stable UUID custom field rules', () => {
  const form = businessProfileForm({ ...baseline, gstRegistered: false });
  assert.equal(businessEditFormSchema.safeParse({ baseline: { ...baseline, gstRegistered: false }, ...form, draft: { ...form.draft, email: 'bad' } }).success, false);
  assert.equal(businessEditFormSchema.safeParse({ baseline, ...form, details: [{ id: '123', label: 'Website', value: 'example.com' }] }).success, false);
  assert.equal(businessCreationDraftSchema.safeParse({ id: baseline.id, mutationId: baseline.id, name: 'Shop', businessType: 'invalid', industry: '', registration: 'sole-proprietorship' }).success, false);
});
test('business contact errors identify the invalid field', () => {
  const saved = { ...baseline, gstRegistered: false };
  const form = businessProfileForm(saved);
  const result = businessEditFormSchema.safeParse({
    baseline: saved, ...form, draft: { ...form.draft, phone: '123abc4567', pan: 'invalid' },
  });
  assert.equal(result.success, false);
  if (!result.success) {
    assert.match(result.error.issues.find(issue => issue.path[0] === 'phone')?.message ?? '', /digits/);
    assert.match(result.error.issues.find(issue => issue.path[0] === 'pan')?.message ?? '', /^Invalid PAN/);
  }
});
