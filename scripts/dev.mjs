import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile, chmod, unlink } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { parseEnv } from 'node:util';
import { appEnvironment, rootEnvFile } from './environment.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sharedEnv = rootEnvFile;
const args = process.argv.slice(2).filter(arg => arg !== '--');
const action = args.shift() ?? 'help';
const allowed = new Set(['setup', 'backend', 'db', 'web', 'mobile', 'mobile:docker', 'desktop', 'down', 'status', 'logs']);
if (!allowed.has(action)) {
  console.log('Use pnpm docker:setup, dev:backend, dev:web, dev:mobile, dev:mobile:docker, dev:desktop, docker:db, docker:down, docker:status or docker:logs.');
  process.exit(action === 'help' ? 0 : 1);
}

async function setup() {
  const rootValues = existsSync(sharedEnv) ? parseEnv(await readFile(sharedEnv, 'utf8')) : {};
  const values = { ...rootValues };
  const oldFiles = [];
  const retain = (key, value) => { if (values[key] === undefined || values[key] === '') values[key] = value; };
  for (const app of ['api', 'mobile', 'web', 'desktop']) {
    const file = new URL(`../apps/${app}/.env`, import.meta.url);
    if (!existsSync(file)) continue;
    const previous = parseEnv(await readFile(file, 'utf8'));
    for (const [key, value] of Object.entries(previous)) {
      const mapped = key === 'VITE_API_URL' ? (app === 'web' ? 'WEB_API_URL' : 'DESKTOP_API_URL') :
        key === 'EXPO_PUBLIC_API_URL' ? 'MOBILE_API_URL' :
        key === 'VITE_SENTRY_DSN' || key === 'EXPO_PUBLIC_SENTRY_DSN' ? `${app.toUpperCase()}_SENTRY_DSN` :
        key === 'VITE_UPDATE_FEED_URL' ? 'DESKTOP_UPDATE_FEED_URL' : key;
      retain(mapped, value);
    }
    oldFiles.push(file);
  }
  // Old Neon CLI output contains owner credentials, not runtime URLs.
  const provisioning = new URL('../.env.local', import.meta.url);
  if (existsSync(provisioning)) {
    const old = parseEnv(await readFile(provisioning, 'utf8'));
    retain('NEON_ADMIN_DATABASE_URL', old.DATABASE_URL_UNPOOLED || old.DATABASE_URL || '');
    for (const [key, value] of Object.entries(old)) if (!['DATABASE_URL', 'DATABASE_URL_UNPOOLED'].includes(key)) retain(key, value);
    oldFiles.push(provisioning);
  }
  if (!values.JWT_SECRET || values.JWT_SECRET === 'generate-with-openssl-rand-base64-32') values.JWT_SECRET = randomBytes(32).toString('hex');
  if (process.env.DATABASE_PROVIDER === 'local') {
    for (const key of ['POS_DB_PASSWORD', 'POS_DB_ADMIN_PASSWORD']) if (!values[key]) values[key] = randomBytes(24).toString('hex');
    const local = `postgresql://pos_app:${values.POS_DB_PASSWORD}@localhost:5432/pos_dev`;
    Object.assign(values, { DATABASE_PROVIDER: 'local', DATABASE_URL: local, DATABASE_URL_UNPOOLED: local });
  }
  let text = existsSync(sharedEnv) ? await readFile(sharedEnv, 'utf8') : await readFile(new URL('../.env.example', import.meta.url), 'utf8');
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${JSON.stringify(value)}`;
    text = new RegExp(`^${key}=.*$`, 'm').test(text) ? text.replace(new RegExp(`^${key}=.*$`, 'm'), () => line) : text.trimEnd() + '\n' + line + '\n';
  }
  await writeFile(sharedEnv, text, { mode: 0o600 });
  await chmod(sharedEnv, 0o600);
  const saved = parseEnv(await readFile(sharedEnv, 'utf8'));
  for (const [key, value] of Object.entries(values)) if (saved[key] !== value) throw new Error(`Environment migration could not preserve ${key}; legacy files retained`);
  for (const file of oldFiles) await unlink(file);
  console.log('Root .env ready. Existing values/JWT preserved; legacy app env files migrated and removed.');
}

function run(command, commandArgs, env = process.env) {
  return new Promise((resolve, reject) => {
    // pnpm can be a JS entrypoint or its standalone native executable. Only
    // JS entrypoints go through Node; never interpret the native binary as JS.
    const pnpmPath = command === 'pnpm' ? process.env.npm_execpath : undefined;
    const pnpmScript = pnpmPath && /\.[cm]?js$/i.test(pnpmPath);
    const child = spawn(pnpmScript ? process.execPath : pnpmPath ?? command,
      pnpmScript ? [pnpmPath, ...commandArgs] : commandArgs,
      { cwd: root, env, stdio: 'inherit' });
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', terminate);
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', terminate);
      if (code === 0) resolve();
      else reject(new Error(`${command} stopped (${signal ?? code})`));
    });
  });
}

function mobileOptions() {
  const options = {};
  while (args.length) {
    const flag = args.shift();
    if (!['--device', '--host'].includes(flag) || !args.length) throw new Error('Use --device android|ios|phone and optional --host <LAN IPv4>');
    options[flag.slice(2)] = args.shift();
  }
  const device = options.device ?? 'android';
  if (!['android', 'ios', 'phone'].includes(device)) throw new Error('Device must be android, ios or phone');
  let host = device === 'android' ? '10.0.2.2' : '127.0.0.1';
  if (device === 'phone') {
    const candidates = Object.values(networkInterfaces()).flat().filter(address =>
      address && address.family === 'IPv4' && !address.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.address));
    const addresses = [...new Set(candidates.map(address => address.address))];
    if (!options.host && addresses.length !== 1) throw new Error('Choose your Wi-Fi LAN address with --device phone --host <IPv4>. More than one network (or no LAN network) was found.');
    host = options.host ?? addresses[0];
    if (!addresses.includes(host)) throw new Error('--host must be an IPv4 address on this computer’s LAN interface');
  } else if (options.host) throw new Error('--host is for physical phones; select --device phone');
  return { host, lan: device === 'phone' };
}

try {
  if (action === 'setup') {
    await setup();
    console.log('Ready. Start Docker, then choose a dev command. Existing database volumes are never reset by setup.');
    process.exit(0);
  }
  if (!existsSync(sharedEnv)) throw new Error('Run pnpm docker:setup first.');
  const configured = parseEnv(await readFile(sharedEnv, 'utf8'));
  const provider = process.env.DATABASE_PROVIDER ?? configured.DATABASE_PROVIDER ?? 'neon';
  if (!['neon','local'].includes(provider)) throw new Error('DATABASE_PROVIDER must be neon or local');
  if (action === 'db' && provider === 'neon') throw new Error('Neon is selected; no local database is needed. Use pnpm dev:backend.');
  if (!['down','status','logs'].includes(action) && provider === 'neon') {
    for (const key of ['DATABASE_URL','DATABASE_URL_UNPOOLED']) {
      const value = process.env[key] ?? configured[key];
      if (!value || !new URL(value).hostname.endsWith('.neon.tech')) throw new Error('Configure restricted Neon URLs with pnpm neon:configure first.');
    }
  }
  const compose = ['compose', '--env-file', '.env', '-f', 'compose.yaml', ...(provider === 'local' ? ['-f','compose.local.yaml'] : [])];
  if (['down', 'status', 'logs'].includes(action)) {
    if (action !== 'logs' && args.length) throw new Error('Unexpected arguments');
    await run('docker', [...compose, '--profile', '*', action === 'status' ? 'ps' : action,
      ...(action === 'logs' ? ['--tail', '100', ...args] : [])]);
  } else {
    const mobile = action.startsWith('mobile') ? mobileOptions() : undefined;
    if (!mobile && args.length) throw new Error('Unexpected arguments');
    const env = { ...configured, ...process.env };
    if (mobile) {
      const port = env.API_PORT || '3000';
      env.MOBILE_API_URL = `http://${mobile.host}:${port}`;
      env.MOBILE_DEV_HOST = mobile.host;
      env.API_BIND_ADDRESS = mobile.lan ? '0.0.0.0' : '127.0.0.1';
      env.MOBILE_BIND_ADDRESS = mobile.lan ? '0.0.0.0' : '127.0.0.1';
    }
    const service = action === 'web' ? 'web' : action === 'mobile:docker' ? 'mobile' : action === 'db' ? 'db' : 'api';
    await run('docker', [...compose, 'up', '-d', '--build', '--wait', service], env);
    if (action === 'db') console.log(`PostgreSQL only: localhost:${env.DB_PORT ?? '5432'}. Run the migration command before starting a host API.`);
    else console.log(`Database: ${provider === 'neon' ? 'shared Neon (no local PostgreSQL)' : 'local PostgreSQL'}.`);
    if (action !== 'db') console.log(`Backend: http://${mobile?.host ?? 'localhost'}:${env.API_PORT ?? '3000'} (docs at /docs).`);
    if (action === 'web') console.log(`Web: http://localhost:${env.WEB_PORT ?? '5173'} (API requests use /api).`);
    if (action === 'mobile:docker') console.log('Metro: port 8081. Open the installed development build; use pnpm docker:logs mobile for the connection URL. Native compilation/emulators run on your host.');
    if (action === 'mobile') {
      console.log(`Starting host Metro with API ${env.MOBILE_API_URL}. Docker backend remains running when Metro exits.`);
      await run('pnpm', ['--filter', 'mobile', 'run', 'dev', '--host', 'lan', '--port', '8081'], {
        ...appEnvironment('mobile', configured, env), EXPO_PUBLIC_API_URL: env.MOBILE_API_URL, REACT_NATIVE_PACKAGER_HOSTNAME: mobile.host,
      });
    }
    if (action === 'desktop') {
      console.log('Starting Electron on this computer. Docker backend remains running when Electron exits.');
      await run('pnpm', ['--filter', 'desktop', 'run', 'dev'], appEnvironment('desktop', configured, env));
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
