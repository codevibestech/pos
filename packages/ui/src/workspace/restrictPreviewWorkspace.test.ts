import test from 'node:test';
import assert from 'node:assert/strict';
import { restrictPreviewWorkspace } from './restrictPreviewWorkspace.ts';
import type { WorkspaceUIAdapter } from './WorkspaceContext.ts';

test('real web sessions cannot inherit synthetic identities or call preview mutations', () => {
  let called = false;
  const preview = { users: [{ id: 'demo-admin' }], currentUser: { name: 'Fake admin' }, addUser: () => { called = true; } } as unknown as WorkspaceUIAdapter;
  const result = restrictPreviewWorkspace(preview);
  assert.equal(result.currentUser, null);
  assert.deepEqual(result.users, []);
  assert.throws(() => result.addUser({ name: 'User', phone: '', roleLabel: 'Admin' }), /not connected/);
  assert.throws(() => result.exportTally({ range: '', email: '', caEmail: '', from: '', to: '' }), /not connected/);
  assert.equal(called, false);
});
