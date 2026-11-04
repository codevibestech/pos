import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { appEnvironment, readRootEnvironment } from './environment.mjs';

const [target, command, ...args] = process.argv.slice(2);
const env = appEnvironment(target, await readRootEnvironment());
let entry;
if (command !== 'node') {
  // Invoke the JS entrypoint directly: works on Windows without a shell/.cmd
  // quoting layer and uses the selected app's existing installed dependencies.
  const app = target === 'provision' ? 'api' : target;
  const require = createRequire(new URL(`../apps/${app}/package.json`, import.meta.url));
  const packageName = { expo: 'expo', vite: 'vite', 'electron-vite': 'electron-vite', 'drizzle-kit': 'drizzle-kit' }[command];
  if (!packageName) throw new Error(`Unsupported tool: ${command}`);
  let manifestPath;
  try { manifestPath = require.resolve(`${packageName}/package.json`); }
  catch (error) {
    if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error;
    // Some tools export only their API. Walk from that installed entrypoint,
    // reading local metadata without assuming a pnpm physical store layout.
    let directory = dirname(require.resolve(packageName));
    for (;;) {
      const candidate = resolve(directory, 'package.json');
      try {
        if (JSON.parse(await readFile(candidate, 'utf8')).name === packageName) { manifestPath = candidate; break; }
      } catch (readError) { if (readError.code !== 'ENOENT') throw readError; }
      const parent = dirname(directory);
      if (parent === directory) throw new Error(`Cannot locate tool package: ${packageName}`);
      directory = parent;
    }
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[command];
  if (!bin) throw new Error(`Missing tool entrypoint: ${command}`);
  entry = resolve(dirname(manifestPath), bin);
}
const child = spawn(process.execPath, entry ? [entry, ...args] : args, { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
