import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "./password.ts";
import { loginSchema, registerSchema } from "@pos/contracts";

test("password hashes use independent salts and verify without storing plaintext", async () => {
  const password = "a development password 🔑";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$131072\$8\$1\$/);
  assert.ok(!first.includes(password));
  assert.ok(await verifyPassword(password, first));
  assert.equal(await verifyPassword(password + "x", first), false);
});

test("unknown and malformed credentials fail safely", async () => {
  for (const hash of [null, "plaintext", "scrypt$999999999$8$1$bad$bad"]) {
    assert.equal(await verifyPassword("not a real password", hash), false);
  }
});

test("registration bounds password length without trimming or truncating", () => {
  const phone = "+919876543210";
  const registration = { phone, code: "123456", business: { id: "01900000-0000-7000-8000-000000000001", name: "Shop" } };
  assert.equal(registerSchema.safeParse({ ...registration, password: "short" }).success, false);
  assert.equal(registerSchema.safeParse({ ...registration, password: "x".repeat(129) }).success, false);
  const password = " spaces are significant ";
  assert.equal(registerSchema.parse({ ...registration, password }).password, password);
  assert.equal(loginSchema.safeParse({ phone, password: "" }).success, false);
});
