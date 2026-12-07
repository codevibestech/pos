import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { generateKeyPairSync, createPrivateKey, createPublicKey } from 'node:crypto';
import { configureOfflineKeys } from './offline-keys.mjs';

test('offline key setup preserves root values and keys, rejecting partial/mismatched pairs without changing the file', t => {
  const scratch = join(import.meta.dirname, '../apps/desktop/.scratch');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'offline-keys-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = pathToFileURL(join(directory, '.env'));
  writeFileSync(file, '# retain this comment\nDATABASE_URL="synthetic-private-value"\nOFFLINE_GRANT_PRIVATE_KEY=\nOFFLINE_GRANT_PUBLIC_KEY=\n');
  configureOfflineKeys(file);
  const first = readFileSync(file, 'utf8'); const values = parseEnv(first);
  assert.ok(first.startsWith('# retain this comment\nDATABASE_URL="synthetic-private-value"\n'));
  const key = createPrivateKey({ key: Buffer.from(values.OFFLINE_GRANT_PRIVATE_KEY, 'base64'), format: 'der', type: 'pkcs8' });
  assert.equal(key.asymmetricKeyType, 'ed25519');
  assert.equal(createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64'), values.OFFLINE_GRANT_PUBLIC_KEY);
  configureOfflineKeys(file); assert.equal(readFileSync(file, 'utf8'), first);
  const mismatched = first.replace(values.OFFLINE_GRANT_PUBLIC_KEY, generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
  writeFileSync(file, mismatched); assert.throws(() => configureOfflineKeys(file), /do not match/); assert.equal(readFileSync(file, 'utf8'), mismatched);
  const partial = `OFFLINE_GRANT_PUBLIC_KEY=${values.OFFLINE_GRANT_PUBLIC_KEY}\n`;
  writeFileSync(file, partial); assert.throws(() => configureOfflineKeys(file), /without its private key/); assert.equal(readFileSync(file, 'utf8'), partial);
  assert.deepEqual(readdirSync(directory), ['.env']);
});
