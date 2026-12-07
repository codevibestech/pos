import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);
const electron = require("electron");
const result = spawnSync(
  electron,
  [
    "-e",
    `const Database = require(process.argv[1]); const db = new Database(':memory:'); db.exec('CREATE TABLE probe(value INTEGER); INSERT INTO probe VALUES(42)'); if(db.prepare('SELECT value FROM probe').get().value !== 42) process.exit(1); db.close(); console.log('Electron native SQLite smoke passed: ' + process.versions.electron);`,
    require.resolve("better-sqlite3"),
  ],
  { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "inherit", windowsHide: true },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
