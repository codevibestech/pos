import test from 'node:test';
import assert from 'node:assert/strict';
import { createPartySchema, partySchema } from '@pos/contracts';
import { partyForm, partyFormInput } from './partyForm.ts';

test('dated opening balances preserve the direction and omit zero amounts', () => {
  const draft = partyForm(fixture(), '', null);
  assert.equal(partyFormInput(draft, null, id, id, id).openingEntry, undefined);
  draft.openingBalance = '12.34';
  draft.openingAsOfDate = '2026-11-10';
  assert.equal(partyFormInput(draft, null, id, id, id).openingEntry?.amountPaise, 1234);
  draft.openingDirection = 'pay';
  assert.deepEqual(partyFormInput(draft, null, id, id, id).openingEntry, { id, amountPaise: -1234, asOfDate: '2026-11-10' });
  assert.equal(partyFormInput(draft, null, id, id).openingEntry, undefined);
});
const id='01900000-0000-7000-8000-000000000001';
function fixture() {
  const {mutationId:_,...values}=createPartySchema.parse({id,mutationId:id,name:'Party',creditLimitPaise:Number.MAX_SAFE_INTEGER,shipping:{addresses:[{id,name:'Shipping',address:'Street',stateCode:29,city:null,pincode:null}],defaultAddressId:id},customValues:[{fieldId:id,value:'Retain archived field'}]});
  return partySchema.parse({...values,businessId:id,version:1,createdAt:'2026-11-06T00:00:00Z',updatedAt:'2026-11-06T00:00:00Z',archivedAt:null,openingEntry:null});
}
test('party editor preserves shipping identities, default, custom IDs and exact credit limit',()=>{
  const profile=fixture(), draft=partyForm(profile,'',null), input=partyFormInput(draft,null,id,id);
  assert.equal(input.creditLimitPaise,Number.MAX_SAFE_INTEGER); assert.deepEqual(input.shipping,profile.shipping); assert.deepEqual(input.customValues,profile.customValues); assert.equal(input.openingEntry,undefined);
  draft.creditLimit=''; assert.equal(partyFormInput(draft,null,id,id).creditLimitPaise,null);
  draft.creditLimit='0'; assert.equal(partyFormInput(draft,null,id,id).creditLimitPaise,0);
});
test('months and missing default cannot silently change the wire meaning',()=>{
  const draft=partyForm(fixture(),'',null); draft.creditUnit='months'; assert.throws(()=>partyFormInput(draft,null,id,id),/pending/);
  draft.creditUnit='weeks'; draft.creditPeriod='2'; assert.equal(partyFormInput(draft,null,id,id).creditPeriodDays,14);
  draft.shipping[0]!.isDefault=false; assert.throws(()=>partyFormInput(draft,null,id,id),/default/);
});
