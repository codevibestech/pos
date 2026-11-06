import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, readdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';

const { Client } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('pg');
const exec = promisify(execFile);
/** Isolated fixtures only. Never accepts an existing database URL. */
export async function withDisposablePostgres(run) {
  const container = `pos-test-${randomBytes(6).toString('hex')}`;
  const password = randomBytes(24).toString('hex');
  let started = false;
  let admin;
  let app;
  try {
    await exec('docker', ['run', '--detach', '--rm', '--name', container, '--publish', '127.0.0.1::5432', '--env', `POSTGRES_PASSWORD=${password}`, 'postgres:16-alpine'], { timeout: 180_000 });
    started = true;
    const { stdout } = await exec('docker', ['port', container, '5432/tcp']);
    const port = Number(stdout.trim().split(':').at(-1));
    for (let attempt = 0; attempt < 60; attempt++) {
      const probe = new Client({ host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres', connectionTimeoutMillis: 1000 });
      try { await probe.connect(); admin = probe; break; }
      catch { await probe.end().catch(() => {}); await pause(500); }
    }
    if (!admin) throw new Error('Disposable PostgreSQL did not become ready');
    await admin.query(`CREATE ROLE pos_auth_app LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS`);
    await admin.query('CREATE DATABASE pos_auth_test OWNER pos_auth_app');
    const databaseUrl = `postgresql://pos_auth_app:${password}@127.0.0.1:${port}/pos_auth_test`;
    app = new Client({ connectionString: databaseUrl });
    await app.connect();
    const journal = JSON.parse(await readFile(new URL('../../apps/api/drizzle/meta/_journal.json', import.meta.url), 'utf8'));
    for (const entry of journal.entries) await app.query(await readFile(new URL(`../../apps/api/drizzle/${entry.tag}.sql`, import.meta.url), 'utf8'));
    for (const name of (await readdir(new URL('../../apps/api/drizzle/manual/', import.meta.url))).filter(name => name.endsWith('.sql')).sort()) {
      await app.query(await readFile(new URL(`../../apps/api/drizzle/manual/${name}`, import.meta.url), 'utf8'));
    }
    await app.end(); app = undefined;
    await admin.end(); admin = undefined;
    await run(databaseUrl);
  } finally {
    await app?.end(); await admin?.end();
    if (started) { await exec('docker', ['rm', '--force', container]); console.log('Removed disposable PostgreSQL container.'); }
  }
}
