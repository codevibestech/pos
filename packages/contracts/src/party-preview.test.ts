import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partyPreviewDraftSchema, shippingAddressDraftSchema, partySettingsPreviewSchema, partyDraftSchemaForDate } from './party-preview.ts';

const draft = {
  type: 'Customer', category: '', name: '  Sample Party  ', phone: '', gstin: '', pan: '', email: '',
  openingBalance: '0', openingDirection: 'collect', billing: { address: '', pincode: '', state: '', city: '' },
  shipping: [], creditPeriod: '30', creditLimit: '0', contactName: '', dateOfBirth: '', bankNumber: '',
  bankConfirm: '', ifsc: '', accountHolder: '', bankName: '', branchName: '', upi: '',
};
test('party preview allows optional advanced fields and normalizes names', () => {
  assert.equal(partyPreviewDraftSchema.parse(draft).name, 'Sample Party');
  for (const changes of [{name:' '}, {phone:'abc'}, {email:'wrong'}, {pan:'invalid'}, {openingBalance:'1.001'}, {creditPeriod:'1.5'}, {billing:{...draft.billing,pincode:'12'}}]) {
    assert.equal(partyPreviewDraftSchema.safeParse({...draft,...changes}).success, false);
  }
});
test('partially entered bank details and invalid shipping addresses cannot silently save', () => {
  assert.equal(partyPreviewDraftSchema.safeParse({...draft,bankName:'Example Bank'}).success, false);
  assert.equal(partyPreviewDraftSchema.safeParse({...draft,bankNumber:'123456789',bankConfirm:'987654321'}).success, false);
  assert.equal(partyPreviewDraftSchema.safeParse({...draft,bankNumber:'123456789',bankConfirm:'123456789'}).success, true);
  assert.equal(shippingAddressDraftSchema.safeParse({...draft.billing,name:'Office'}).success,false);
  assert.equal(shippingAddressDraftSchema.safeParse({...draft.billing,name:'Office',address:'Example road'}).success,true);
});

test('credit units retain their chosen meaning without implicit conversion', () => {
  assert.equal(partyPreviewDraftSchema.parse(draft).creditUnit, 'days');
  for (const creditUnit of ['days','weeks','months']) assert.equal(partyPreviewDraftSchema.parse({...draft,creditPeriod:'2',creditUnit}).creditUnit,creditUnit);
  assert.equal(partyPreviewDraftSchema.safeParse({...draft,creditUnit:'years'}).success,false);
});
test('party settings reject blank and duplicate custom names and unsupported templates', () => {
  const settings = {milestonesEnabled:false,milestoneTemplate:'thanks',birthdayEnabled:false,birthdayTemplate:'smiles',customFields:[]};
  assert.equal(partySettingsPreviewSchema.safeParse(settings).success,true);
  assert.equal(partySettingsPreviewSchema.safeParse({...settings,milestoneTemplate:'unknown'}).success,false);
  assert.equal(partySettingsPreviewSchema.safeParse({...settings,customFields:[{id:'a',name:' '}]}).success,false);
  assert.equal(partySettingsPreviewSchema.safeParse({...settings,customFields:[{id:'a',name:'License'},{id:'b',name:'license'}]}).success,false);
});

// Validation is feedback only, not bank ownership or registration verification.
test('bank, IFSC and UPI validation accepts optional blanks and checks supplied formats', () => {
  assert.equal(partyPreviewDraftSchema.safeParse({...draft,bankNumber:'000123456',bankConfirm:'000123456',ifsc:'icic0001234',upi:'sample@bank'}).success,true);
  for (const changes of [{bankNumber:'12345678',bankConfirm:'12345678'}, {bankNumber:'hfhh',bankConfirm:'hfhh'}, {ifsc:'sdcsdc'}, {upi:'missing-handle'}]) assert.equal(partyPreviewDraftSchema.safeParse({...draft,...changes}).success,false);
  assert.equal(partyPreviewDraftSchema.parse({...draft,phone:' ',pan:' ',gstin:' ',email:' '}).phone,'');
});
test('birth dates must be real calendar dates and not later than the supplied local day', () => {
  const schema = partyDraftSchemaForDate('2026-11-03');
  assert.equal(schema.safeParse({...draft,dateOfBirth:'2000-02-29'}).success,true);
  for (const dateOfBirth of ['2025-02-29','2026-02-30','2027-01-01']) assert.equal(schema.safeParse({...draft,dateOfBirth}).success,false);
});
