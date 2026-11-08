import test from 'node:test';
import assert from 'node:assert/strict';
import { authFormDraftSchema } from './auth-forms.ts';
import { businessOnboardingSchema, GST_STATES } from './gst-states.ts';
import { createBusinessSchema } from './auth.ts';

const draft = { method: 'password', register: true, phone: '+919876543210', password: 'unchanged password ', confirmPassword: 'unchanged password ', businessName: 'Shop', code: '', codeRequested: false };
test('signup confirmation uses canonical password rules and preserves whitespace', () => {
  assert.equal(authFormDraftSchema.parse(draft).password, draft.password);
  assert.equal(authFormDraftSchema.safeParse({ ...draft, confirmPassword: draft.password.trim() }).success, false);
  assert.equal(authFormDraftSchema.safeParse({ ...draft, password: 'short', confirmPassword: 'short' }).success, false);
  assert.equal(authFormDraftSchema.safeParse({ ...draft, businessName: ' ' }).success, false);
  assert.equal(authFormDraftSchema.safeParse({ ...draft, codeRequested: true, code: '12' }).success, false);
  assert.equal(authFormDraftSchema.safeParse({ ...draft, register: false, password: 'x', confirmPassword: '' }).success, true);
});
test('OTP drafts validate only requested fields and cannot accept demo-code shortcuts', () => {
  const otp = { ...draft, method: 'otp', password: '', confirmPassword: '' };
  assert.equal(authFormDraftSchema.safeParse(otp).success, true);
  assert.equal(authFormDraftSchema.safeParse({ ...otp, codeRequested: true, code: '12' }).success, false);
  assert.equal(authFormDraftSchema.safeParse({ ...otp, codeRequested: true, code: '123456' }).success, true); // Format only; API still verifies.
});
test('current domestic onboarding state catalog is unique and does not alter legacy API acceptance', () => {
  const base = { id: '01900000-0000-7000-8000-000000000001', name: 'Shop' };
  assert.equal(new Set(GST_STATES.map(row => row.code)).size, GST_STATES.length);
  for (const state of GST_STATES) assert.equal(businessOnboardingSchema.safeParse({ ...base, stateCode: state.code }).success, true);
  for (const code of [0, 25, 28, 42, 99]) assert.equal(businessOnboardingSchema.safeParse({ ...base, stateCode: code }).success, false);
  assert.equal(createBusinessSchema.safeParse({ ...base, stateCode: 28 }).success, true);
  assert.equal(GST_STATES.find(row => row.label === 'Karnataka')?.code, 29);
  assert.equal(GST_STATES.find(row => row.label === 'Ladakh')?.code, 38);
});
