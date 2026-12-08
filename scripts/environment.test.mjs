import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appEnvironment } from './environment.mjs';

const configured = {
  DATABASE_URL: 'postgresql://app:secret@database.invalid/db', JWT_SECRET: 'server-signing-secret',
  NEON_ADMIN_DATABASE_URL: 'postgresql://owner:secret@database.invalid/db', POS_DB_PASSWORD: 'database-password',
  S3_SECRET_ACCESS_KEY: 'storage-secret', GSP_CLIENT_SECRET: 'provider-secret',
  NODE_ENV: 'development', WEB_API_URL: '/api', DESKTOP_API_URL: 'http://localhost:3000',
  MOBILE_API_URL: 'http://10.0.2.2:3000', CLIENT_SENTRY_DSN: 'https://public@example.invalid/1',
  DESKTOP_UPDATE_FEED_URL: 'https://updates.example.invalid', UNKNOWN_SECRET: 'do-not-forward',
  OFFLINE_GRANT_PRIVATE_KEY: 'server-only-offline-private', OFFLINE_GRANT_PUBLIC_KEY: 'public-offline-pin',
};
test('client processes receive public projection, without root or inherited server credentials', () => {
  for (const target of ['web', 'desktop', 'mobile']) {
    const env = appEnvironment(target, configured, {
      PATH: '/usr/bin', DATABASE_URL: configured.DATABASE_URL, JWT_SECRET: configured.JWT_SECRET,
      INHERITED_PRIVATE_KEY: 'private', UNKNOWN_SECRET: 'inherited', GSP_CLIENT_ID: 'private-id',
    });
    for (const key of ['DATABASE_URL', 'JWT_SECRET', 'OFFLINE_GRANT_PRIVATE_KEY', 'NEON_ADMIN_DATABASE_URL', 'POS_DB_PASSWORD', 'S3_SECRET_ACCESS_KEY',
      'GSP_CLIENT_SECRET', 'INHERITED_PRIVATE_KEY', 'UNKNOWN_SECRET', 'GSP_CLIENT_ID']) assert.equal(env[key], undefined, `${target}:${key}`);
    assert.equal(env.PATH, '/usr/bin');
    assert.equal(env.NODE_ENV, undefined);
  }
  assert.equal(appEnvironment('web', configured, {}).VITE_API_URL, '/api');
  assert.equal(appEnvironment('desktop', configured, {}).VITE_API_URL, 'http://localhost:3000');
  assert.equal(appEnvironment('desktop', configured, {}).VITE_UPDATE_FEED_URL, configured.DESKTOP_UPDATE_FEED_URL);
  assert.equal(appEnvironment('desktop', configured, {}).VITE_OFFLINE_GRANT_PUBLIC_KEY, configured.OFFLINE_GRANT_PUBLIC_KEY);
  assert.equal(appEnvironment('web', configured, {}).VITE_OFFLINE_GRANT_PUBLIC_KEY, undefined);
  assert.equal(appEnvironment('api', configured, {}).OFFLINE_GRANT_PRIVATE_KEY, configured.OFFLINE_GRANT_PRIVATE_KEY);
  assert.equal(appEnvironment('mobile', configured, {}).EXPO_PUBLIC_API_URL, configured.MOBILE_API_URL);
  assert.equal(appEnvironment('mobile', configured, {}).EXPO_NO_DOTENV, '1');
  const different = { ...configured, WEB_SENTRY_DSN: 'web-public-dsn', DESKTOP_SENTRY_DSN: 'desktop-public-dsn', MOBILE_SENTRY_DSN: 'mobile-public-dsn' };
  assert.equal(appEnvironment('web', different, {}).VITE_SENTRY_DSN, 'web-public-dsn');
  assert.equal(appEnvironment('desktop', different, {}).VITE_SENTRY_DSN, 'desktop-public-dsn');
  assert.equal(appEnvironment('mobile', different, {}).EXPO_PUBLIC_SENTRY_DSN, 'mobile-public-dsn');
});
test('server and provisioning are distinct; explicit process values beat root settings', () => {
  const env = appEnvironment('api', configured, { DATABASE_URL: 'test-database', NODE_ENV: 'test', JWT_SECRET: 'test-secret' });
  assert.equal(env.DATABASE_URL, 'test-database'); assert.equal(env.JWT_SECRET, 'test-secret'); assert.equal(env.NODE_ENV, 'test');
  assert.equal(env.NEON_ADMIN_DATABASE_URL, undefined); assert.equal(env.UNKNOWN_SECRET, undefined);
  assert.equal(appEnvironment('provision', configured, {}).NEON_ADMIN_DATABASE_URL, configured.NEON_ADMIN_DATABASE_URL);
  const mobile = appEnvironment('mobile', configured, { EXPO_PUBLIC_API_URL: 'http://192.168.1.2:3000', NODE_ENV: 'production' });
  assert.equal(mobile.EXPO_PUBLIC_API_URL, 'http://192.168.1.2:3000'); assert.equal(mobile.NODE_ENV, 'production');
});
test('clients build without a private .env in CI and reject unsupported targets', () => {
  assert.equal(appEnvironment('web', {}, {}).VITE_API_URL, '/api');
  assert.equal(appEnvironment('desktop', {}, {}).VITE_API_URL, 'http://localhost:3000');
  assert.equal(appEnvironment('mobile', {}, {}).EXPO_PUBLIC_API_URL, 'http://10.0.2.2:3000');
  assert.throws(() => appEnvironment('other', {}, {}), /Unknown environment target/);
});

test('desktop invitation origin is a public root projection and never forwards server keys', () => {
  const env = appEnvironment('desktop', {...configured, DESKTOP_WEB_ORIGIN:'https://pos.example.test'}, {});
  assert.equal(env.VITE_WEB_ORIGIN,'https://pos.example.test');
  assert.equal(env.DESKTOP_WEB_ORIGIN,undefined);
  assert.equal(env.JWT_SECRET,undefined);
  assert.equal(env.OFFLINE_GRANT_PRIVATE_KEY,undefined);
  assert.equal(appEnvironment('desktop', {...configured, DESKTOP_WEB_ORIGIN:'https://saved.example.test'}, {DESKTOP_WEB_ORIGIN:'https://override.example.test'}).VITE_WEB_ORIGIN,'https://override.example.test');
});
