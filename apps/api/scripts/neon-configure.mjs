import { randomBytes } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';

// Provision only the restricted SQL role. The CLI owns project/branch services.
// The owner URL is injected for this command, never copied to the API runtime.
const ownerUrl = process.env.NEON_ADMIN_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
if (!ownerUrl) throw new Error('NEON_ADMIN_DATABASE_URL is required for initial role setup');
const admin = new URL(ownerUrl);
if (!admin.hostname.endsWith('.neon.tech')) throw new Error('Expected a Neon database endpoint');
admin.hostname = admin.hostname.replace('-pooler.', '.');
admin.searchParams.set('sslmode', 'verify-full');
const role = 'pos_app';
const client = new pg.Client({ connectionString: admin.href, enableChannelBinding: true, connectionTimeoutMillis: 15000 });
const envFile = new URL(process.env.NEON_RUNTIME_ENV_FILE ?? '../.env', import.meta.url);
const existing = await readFile(envFile, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error; });
const savedUrl = existing.match(/^DATABASE_URL=['"]?([^\r\n'"]+)/m)?.[1];
const saved = savedUrl ? new URL(savedUrl) : null;
const sameEndpoint = saved?.hostname.replace('-pooler.', '.') === admin.hostname && saved?.pathname === admin.pathname && saved?.username === role;
const password = sameEndpoint ? decodeURIComponent(saved.password) : randomBytes(32).toString('hex');
try {
  await client.connect();
  const { rows: [found] } = await client.query('SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname=$1', [role]);
  if (found && !sameEndpoint) throw new Error('pos_app already exists: supply its existing runtime credentials instead of rotating an unknown password');
  if (found?.rolsuper || found?.rolbypassrls) throw new Error('Existing application role bypasses RLS; resolve its privileges before proceeding');
  if (!found) {
    // Password is locally generated hex. SQL literals are quoted explicitly.
    const literal = "'" + password.replaceAll("'", "''") + "'";
    await client.query(`CREATE ROLE pos_app LOGIN PASSWORD ${literal} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
  }
  const database = decodeURIComponent(admin.pathname.slice(1));
  const identifier = '"' + database.replaceAll('"', '""') + '"';
  await client.query(`GRANT CONNECT, CREATE ON DATABASE ${identifier} TO pos_app`);
  await client.query('GRANT USAGE, CREATE ON SCHEMA public TO pos_app');
  const direct = new URL(admin); direct.username = role; direct.password = password;
  const pooled = new URL(direct);
  // The endpoint component is the first DNS label; preserve the regional suffix.
  const parts = direct.hostname.split('.'); parts[0] += '-pooler'; pooled.hostname = parts.join('.');
  let next = existing;
  const values = { DATABASE_URL: pooled.href, DATABASE_URL_UNPOOLED: direct.href, DATABASE_PROVIDER: 'neon' };
  if (!/^JWT_SECRET=/m.test(next)) values.JWT_SECRET = randomBytes(32).toString('hex');
  if (!/^NODE_ENV=/m.test(next)) values.NODE_ENV = 'development';
  if (!/^PORT=/m.test(next)) values.PORT = '3000';
  if (!/^AUTH_METHOD=/m.test(next)) values.AUTH_METHOD = 'password';
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    next = new RegExp(`^${key}=.*$`, 'm').test(next) ? next.replace(new RegExp(`^${key}=.*$`, 'm'), line) : next.trimEnd() + '\n' + line + '\n';
  }
  await writeFile(envFile, next, { mode: 0o600 });
  await chmod(envFile, 0o600);
  console.log('Configured apps/api/.env: restricted pooled runtime, direct migrations, Neon provider. Owner credentials were not copied.');
} finally { await client.end(); }
