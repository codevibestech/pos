import assert from "node:assert/strict";
import { sessionResponseSchema } from "@pos/contracts";
import { uuidv7 } from "uuidv7";

/** Preserve account-only fixtures for modules that exercise pre-business access. */
export async function createLegacyTestAccount(base: string, phone: string, password: string, name?: string) {
  const { pool } = await import("../../db/client.ts");
  const { hashPassword } = await import("./password.ts");
  const userId = uuidv7();
  await pool.query("insert into users (id, phone, password_hash, name) values ($1, $2, $3, $4)",
    [userId, phone, await hashPassword(password), name ?? null]);
  const response = await fetch(base + "/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, password }),
  });
  assert.equal(response.status, 200);
  return { ...sessionResponseSchema.parse(await response.json()), userId, phone };
}
