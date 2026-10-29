import { test } from "node:test";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test("optional OTP flow persists security failures and serializes code consumption", { skip: !databaseUrl }, async (t) => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "otp";
  const { pool, closeDb } = await import("../../db/client.ts");
  const service = await import("./auth.service.ts");
  const { hashOtp, verifyAccessToken } = await import("./tokens.ts");
  t.after(closeDb);
  const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
  const code = "123456";
  const challengeId = uuidv7();
  await pool.query("insert into otp_challenges(id,phone,code_hash,expires_at) values($1,$2,$3,now()+interval '5 minutes')", [challengeId, phone, hashOtp(phone, code)]);
  for (let attempt = 1; attempt <= 3; attempt++) {
    await assert.rejects(service.verifyOtp({ phone, code: "654321" }), /Incorrect code/);
    assert.equal((await pool.query("select attempts from otp_challenges where id=$1", [challengeId])).rows[0].attempts, attempt);
  }
  await assert.rejects(service.verifyOtp({ phone, code }), /Too many incorrect attempts/);
  await pool.query("update otp_challenges set consumed_at=now() where id=$1", [challengeId]);
  await pool.query("insert into otp_challenges(id,phone,code_hash,expires_at) values($1,$2,$3,now()+interval '5 minutes')", [uuidv7(), phone, hashOtp(phone, code)]);
  const outcomes = await Promise.allSettled([service.verifyOtp({ phone, code }), service.verifyOtp({ phone, code })]);
  assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
  const completed = outcomes.find((result) => result.status === "fulfilled");
  assert.ok(completed && completed.status === "fulfilled");
  assert.equal(completed.value.businessId, null);
  assert.ok(completed.value.refreshToken);
  assert.equal((await verifyAccessToken(completed.value.accessToken))?.biz, null);
  await assert.rejects(service.login({ phone, password: "a password in OTP mode" }), /Use otp authentication/);
});
