const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
const { mkdtempSync, rmSync } = require("node:fs");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32" || process.platform !== "win32") return;
  const directory = mkdtempSync(join(context.appOutDir, "sqlite-check-"));
  try {
    const result = spawnSync(
      join(context.appOutDir, "pos-desktop.exe"),
      [
        "-e",
        `
      const Database = require(process.argv[1]);
      const filename = process.argv[2];
      let db = new Database(filename);
      db.pragma('journal_mode=WAL'); db.pragma('synchronous=FULL');
      db.exec('CREATE TABLE probe(value INTEGER); INSERT INTO probe VALUES(42)'); db.close();
      db = new Database(filename);
      if(db.prepare('SELECT value FROM probe').get().value !== 42) process.exit(1);
      db.close(); console.log('Packaged Windows SQLite persistence smoke passed');
    `,
        join(context.appOutDir, "resources", "app.asar", "node_modules", "better-sqlite3"),
        join(directory, "probe.sqlite"),
      ],
      {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        encoding: "utf8",
        windowsHide: true,
        timeout: 30_000,
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0)
      throw new Error(`Packaged SQLite failed to load: ${result.stderr || result.stdout}`);
    console.log(result.stdout.trim());
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};
