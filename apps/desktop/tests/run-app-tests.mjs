// Desktop acceptance (DWP-035/036): the built Electron app, real IPC/SQLite/DPAPI and the
// existing unmodified API on a disposable PostgreSQL. Never points at shared Neon.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { withDisposablePostgres } from '../../../scripts/testing/disposable-postgres.mjs';
import { appEnvironment } from '../../../scripts/environment.mjs';

const desktop = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
// The user chose to reuse Web's installed Playwright instead of adding a desktop dependency.
const webRequire = createRequire(join(desktop, '../web/package.json'));
export const ports = { api: 3204, proxy: 3205, web: 3206 };

function run(args, env, cwd = desktop) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', env, cwd });
    child.on('error', reject); child.on('exit', code => resolve(code ?? 1));
  });
}
// Test-only Ed25519 pair, generated per run and never written to disk.
const keys = generateKeyPairSync('ed25519');
const privateKey = keys.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const publicKey = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const outDir = join(desktop, 'out-test');
rmSync(outDir, { recursive: true, force: true });
const buildEnv = appEnvironment('desktop', {}, {
  ...process.env, DESKTOP_API_URL: `http://127.0.0.1:${ports.proxy}`, OFFLINE_GRANT_PUBLIC_KEY: publicKey,
  DESKTOP_WEB_ORIGIN: `http://127.0.0.1:${ports.web}`,
});
const electronVite = join(dirname(require.resolve('electron-vite/package.json')), 'bin/electron-vite.js');
const buildStatus = await run([electronVite, 'build', '--outDir', outDir], buildEnv);
if (buildStatus !== 0) process.exitCode = buildStatus;
else await withDisposablePostgres(async databaseUrl => {
  Object.assign(process.env, {
    DATABASE_URL: databaseUrl, DATABASE_PROVIDER: 'local', NODE_ENV: 'test', AUTH_METHOD: 'password',
    JWT_SECRET: randomBytes(32).toString('hex'), PORT: String(ports.api),
    OFFLINE_GRANT_PRIVATE_KEY: privateKey, OFFLINE_GRANT_PUBLIC_KEY: publicKey,
  });
  const { createApp } = await import('../../api/src/app.ts');
  const { closeDb, verifyDatabaseRole } = await import('../../api/src/db/client.ts');
  await verifyDatabaseRole();
  const server = createApp().listen(ports.api, '127.0.0.1');
  try {
    await once(server, 'listening');
    const cli = join(dirname(webRequire.resolve('@playwright/test/package.json')), 'cli.js');
    process.exitCode = await run([cli, 'test', '--config', join(desktop, 'tests/playwright.config.ts'), ...process.argv.slice(2)], {
      ...process.env, POS_DESKTOP_TEST_OUT: outDir, POS_DESKTOP_ELECTRON: require('electron'),
      DATABASE_URL: databaseUrl,
    });
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await closeDb();
  }
});
