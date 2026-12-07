import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, rmSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function configureOfflineKeys(file) {
let content;
try { content = readFileSync(file, 'utf8'); }
catch { throw new Error('Create the root .env with pnpm docker:setup before generating offline keys.'); }
const env = parseEnv(content);
let privateKey;
if (env.OFFLINE_GRANT_PRIVATE_KEY) privateKey = createPrivateKey({ key: Buffer.from(env.OFFLINE_GRANT_PRIVATE_KEY, 'base64'), format: 'der', type: 'pkcs8' });
else if (env.OFFLINE_GRANT_PUBLIC_KEY) throw new Error('A public pin already exists without its private key. Restore the matching private key; keys were not replaced.');
else privateKey = generateKeyPairSync('ed25519').privateKey;
if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Offline signing requires an Ed25519 key.');
const publicValue = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).toString('base64');
if (env.OFFLINE_GRANT_PUBLIC_KEY && env.OFFLINE_GRANT_PUBLIC_KEY !== publicValue) throw new Error('The existing offline signing key and public pin do not match. Keys were not replaced.');
const values = { OFFLINE_GRANT_PRIVATE_KEY: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), OFFLINE_GRANT_PUBLIC_KEY: publicValue };
for (const [key, value] of Object.entries(values)) {
  const line = new RegExp(`^${key}=.*$`, 'm');
  content = line.test(content) ? content.replace(line, `${key}=${value}`) : content.replace(/\s*$/, '\n') + `${key}=${value}\n`;
}
const temporary = fileURLToPath(file) + `.offline-${randomUUID()}`;
try {
  writeFileSync(temporary, content, { mode: 0o600 });
  const fd = openSync(temporary, 'r+'); try { fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(temporary, file);
} finally { rmSync(temporary, { force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  configureOfflineKeys(new URL('../.env', import.meta.url));
  console.log('Offline signing pair is configured in the root .env. Restart the API and rebuild desktop to pin this deployment public key.');
}
