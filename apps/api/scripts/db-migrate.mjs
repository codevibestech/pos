import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

const migrationUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!migrationUrl) throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL is required');
if (new URL(migrationUrl).hostname.includes('-pooler.')) throw new Error('Migrations require the direct DATABASE_URL_UNPOOLED connection');
const client = new pg.Client({ connectionString: migrationUrl, enableChannelBinding: true });
const directory = fileURLToPath(new URL('../drizzle/', import.meta.url));
await client.connect();
try {
  const { rows: [role] } = await client.query(
    'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
  );
  if (role.rolsuper || role.rolbypassrls) throw new Error('Use a non-superuser, non-BYPASSRLS application role');
  // Hold one session lock across generated and manual migrations, including
  // two developers/services accidentally starting this job concurrently.
  await client.query("SELECT pg_advisory_lock(hashtext('pos-schema-migrations'))");
  await migrate(drizzle(client), { migrationsFolder: directory });
  await client.query(`CREATE TABLE IF NOT EXISTS drizzle.pos_manual_migrations (
    name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const files = (await readdir(new URL('../drizzle/manual/', import.meta.url)))
    .filter(name => name.endsWith('.sql')).sort();
  for (const name of files) {
    const sql = await readFile(new URL(`../drizzle/manual/${name}`, import.meta.url), 'utf8');
    const hash = createHash('sha256').update(sql).digest('hex');
    const { rows: [existing] } = await client.query('SELECT sha256 FROM drizzle.pos_manual_migrations WHERE name = $1', [name]);
    if (existing) {
      if (existing.sha256 !== hash) throw new Error(`Applied manual migration changed: ${name}. Add a new migration instead.`);
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO drizzle.pos_manual_migrations (name, sha256) VALUES ($1, $2)', [name, hash]);
      await client.query('COMMIT');
      console.log(`Applied manual migration ${name}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
  console.log('Generated migrations and manual security policies are current.');
} finally {
  // Session termination releases the advisory lock even on a failed migration.
  await client.end();
}
