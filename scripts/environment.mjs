import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

export const rootEnvFile = new URL('../.env', import.meta.url);
export async function readRootEnvironment() {
  try { return parseEnv(await readFile(rootEnvFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}
const backendKeys = [
  'NODE_ENV', 'PORT', 'DATABASE_PROVIDER', 'DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'JWT_SECRET', 'AUTH_METHOD',
  'OFFLINE_GRANT_PRIVATE_KEY', 'OFFLINE_GRANT_PUBLIC_KEY',
  'S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
  'GSP_BASE_URL', 'GSP_CLIENT_ID', 'GSP_CLIENT_SECRET', 'MSG_PROVIDER_KEY',
];
const publicKeys = ['VITE_API_URL', 'VITE_WEB_ORIGIN', 'VITE_SENTRY_DSN', 'VITE_UPDATE_FEED_URL', 'VITE_OFFLINE_GRANT_PUBLIC_KEY', 'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SENTRY_DSN'];

/** Tooling only: never import into a client bundle. Process overrides beat .env.
 * Clients receive an explicit public projection, not the shared file/its secrets. */
export function appEnvironment(target, configured, inherited = process.env) {
  if (!['api', 'web', 'desktop', 'mobile', 'provision'].includes(target)) throw new Error(`Unknown environment target: ${target}`);
  const env = { ...inherited };
  // Strip root/server/public configuration from inherited client processes too,
  // including invocations where a developer previously exported the root file.
  for (const key of new Set([...Object.keys(configured), ...backendKeys, ...publicKeys, 'NEON_ADMIN_DATABASE_URL', 'POS_DB_PASSWORD', 'POS_DB_ADMIN_PASSWORD'])) {
    delete env[key];
  }
  for (const key of Object.keys(env)) if (/DATABASE|SECRET|PASSWORD|PRIVATE_KEY|ACCESS_KEY|PROVIDER_KEY|GSP_|S3_|NEON_|^VITE_|^EXPO_PUBLIC_/.test(key)) delete env[key];
  const value = (key, fallback = '') => inherited[key] ?? configured[key] ?? fallback;
  if (target === 'api' || target === 'provision') {
    for (const key of backendKeys) {
      const entry = value(key);
      if (entry !== '') env[key] = entry;
    }
    if (target === 'provision') env.NEON_ADMIN_DATABASE_URL = value('NEON_ADMIN_DATABASE_URL');
    return env;
  }
  // NODE_ENV is a build-tool concern; don't force the backend's development
  // default into a production client build.
  if (inherited.NODE_ENV) env.NODE_ENV = inherited.NODE_ENV;
  if (target === 'mobile') {
    env.EXPO_NO_DOTENV = '1';
    env.EXPO_PUBLIC_API_URL = value('EXPO_PUBLIC_API_URL', value('MOBILE_API_URL', 'http://10.0.2.2:3000'));
    env.EXPO_PUBLIC_SENTRY_DSN = value('EXPO_PUBLIC_SENTRY_DSN', value('MOBILE_SENTRY_DSN') || value('CLIENT_SENTRY_DSN'));
  } else {
    env.VITE_API_URL = value('VITE_API_URL', value(target === 'web' ? 'WEB_API_URL' : 'DESKTOP_API_URL', target === 'web' ? '/api' : 'http://localhost:3000'));
    env.VITE_SENTRY_DSN = value('VITE_SENTRY_DSN', value(target === 'web' ? 'WEB_SENTRY_DSN' : 'DESKTOP_SENTRY_DSN') || value('CLIENT_SENTRY_DSN'));
    if (target === 'desktop') {
      if (value('DESKTOP_WEB_ORIGIN')) env.VITE_WEB_ORIGIN = value('DESKTOP_WEB_ORIGIN');
      env.VITE_UPDATE_FEED_URL = value('VITE_UPDATE_FEED_URL', value('DESKTOP_UPDATE_FEED_URL'));
      env.VITE_OFFLINE_GRANT_PUBLIC_KEY = value('OFFLINE_GRANT_PUBLIC_KEY');
    }
    if (target === 'web') {
      env.API_PROXY_TARGET = value('API_PROXY_TARGET', 'http://localhost:3000');
      env.DEV_POLLING = value('DEV_POLLING', 'false');
    }
  }
  return env;
}
