import * as SQLite from "expo-sqlite";
import { MIGRATIONS } from "./migrations";

/**
 * The local database is the source of truth for the UI.
 *
 * Screens read from here and render immediately. The network is a background
 * sync process, never something a screen waits on — a shop with no internet
 * must still be able to bill a customer and print a receipt.
 */
export const db = SQLite.openDatabaseSync("pos.db");

export function migrate(): void {
  // WAL lets a background sync write while the UI reads.
  db.execSync("PRAGMA journal_mode = WAL");
  db.execSync("PRAGMA foreign_keys = ON");

  const row = db.getFirstSync<{ user_version: number }>("PRAGMA user_version");
  const current = row?.user_version ?? 0;

  for (let version = current; version < MIGRATIONS.length; version++) {
    const sql = MIGRATIONS[version];
    if (!sql) continue;
    db.withTransactionSync(() => {
      db.execSync(sql);
      // Not parameterisable, but `version` is a loop counter we control.
      db.execSync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
