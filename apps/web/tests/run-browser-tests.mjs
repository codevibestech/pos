import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { once } from 'node:events';
import { withDisposablePostgres } from '../../../scripts/testing/disposable-postgres.mjs';
import { appEnvironment } from '../../../scripts/environment.mjs';
import { startTestProxy } from './network-proxy.mjs';

const require = createRequire(import.meta.url);
async function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', env });
    child.on('error', reject); child.on('exit', code => resolve(code ?? 1));
  });
}
// Compile before launching browser/API fixtures; the suite exercises built assets.
const publicEnv = appEnvironment('web', {}, { ...process.env, WEB_API_URL: '/api', VITE_API_URL: '/api' });
const vite = join(dirname(require.resolve('vite/package.json')), 'bin/vite.js');
const buildStatus = await run([vite, 'build'], publicEnv);
if (buildStatus !== 0) { process.exitCode = buildStatus; }
else await withDisposablePostgres(async databaseUrl => {
  Object.assign(process.env, { DATABASE_URL: databaseUrl, DATABASE_PROVIDER: 'local', NODE_ENV: 'test', AUTH_METHOD: 'password', JWT_SECRET: randomBytes(32).toString('hex'), PORT: '3105' });
  const { createApp } = await import('../../api/src/app.ts');
  const { closeDb, verifyDatabaseRole } = await import('../../api/src/db/client.ts');
  await verifyDatabaseRole();
  const server = createApp().listen(3105, '127.0.0.1');
  let proxy;
  try {
    await once(server, 'listening');
    proxy = await startTestProxy();
    const cli = join(dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
    process.exitCode = await run([cli, 'test', ...process.argv.slice(2)], appEnvironment('web', {}, process.env));
  } finally {
    if (proxy) { proxy.closeAllConnections(); await new Promise(resolve => proxy.close(resolve)); }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await closeDb();
  }
});
