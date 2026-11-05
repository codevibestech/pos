import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { promisify } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const exec = promisify(execFile);
const cwd = fileURLToPath(new URL("../", import.meta.url));
const container = `pos-auth-test-${randomBytes(6).toString("hex")}`;
const password = randomBytes(24).toString("hex");
let started = false;
let admin;
let app;
try {
  await exec("docker", ["run", "--detach", "--rm", "--name", container,
    "--publish", "127.0.0.1::5432", "--env", `POSTGRES_PASSWORD=${password}`, "postgres:16-alpine"], { timeout: 180_000 });
  started = true;
  const { stdout } = await exec("docker", ["port", container, "5432/tcp"]);
  const port = Number(stdout.trim().split(":").at(-1));
  for (let attempt = 0; attempt < 60; attempt++) {
    const probe = new pg.Client({ host: "127.0.0.1", port, user: "postgres", password, database: "postgres", connectionTimeoutMillis: 1000 });
    try { await probe.connect(); admin = probe; break; }
    catch { await probe.end().catch(() => {}); await pause(500); }
  }
  if (!admin) throw new Error("Disposable PostgreSQL did not become ready");
  // Random hex is generated locally, never supplied by a user or interpolated from input.
  await admin.query(`CREATE ROLE pos_auth_app LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS`);
  await admin.query("CREATE DATABASE pos_auth_test OWNER pos_auth_app");
  const databaseUrl = `postgresql://pos_auth_app:${password}@127.0.0.1:${port}/pos_auth_test`;
  app = new pg.Client({ connectionString: databaseUrl });
  await app.connect();
  const journal = JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"));
  for (const entry of journal.entries) {
    await app.query(await readFile(new URL(`../drizzle/${entry.tag}.sql`, import.meta.url), "utf8"));
  }
  for (const name of (await readdir(new URL("../drizzle/manual/", import.meta.url))).filter(name => name.endsWith(".sql")).sort()) {
    await app.query(await readFile(new URL(`../drizzle/manual/${name}`, import.meta.url), "utf8"));
  }
  await app.end(); app = undefined;
  await admin.end(); admin = undefined;
  console.log("Testing against disposable PostgreSQL with a non-superuser, non-bypass-RLS application role.");
  const status = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--test", "src/modules/auth/auth.integration.test.ts", "src/modules/auth/otp.integration.test.ts", "src/modules/businesses/businesses.integration.test.ts", "src/modules/invoice-settings/invoice-settings.integration.test.ts", "src/modules/bank-accounts/bank-accounts.integration.test.ts", "src/modules/manage-users/manage-users.integration.test.ts", "src/modules/parties/parties.integration.test.ts", "src/db/tenant.test.ts"], {
      cwd, stdio: "inherit", env: { ...process.env, NODE_ENV: "test", AUTH_METHOD: "password",
        DATABASE_URL: databaseUrl, AUTH_TEST_DATABASE_URL: databaseUrl, JWT_SECRET: randomBytes(32).toString("hex") },
    });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
  process.exitCode = status;
} finally {
  await app?.end();
  await admin?.end();
  if (started) {
    await exec("docker", ["rm", "--force", container]);
    console.log("Removed disposable PostgreSQL container.");
  }
}
