import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { AppError } from "../../http/errors.ts";

// Node's built-in scrypt; OWASP's N=2^17, r=8, p=1 configuration.
const OPTIONS = { N: 131_072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const PREFIX = "scrypt$131072$8$1";
const HASH_BYTES = 64;
let active = 0;

async function derive(password: string, salt: Buffer): Promise<Buffer> {
  // Bound memory even when requests arrive faster than hashing can finish.
  if (active >= 2) throw new AppError(429, "too_many_requests", "Sign-in is busy. Try again shortly.");
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, HASH_BYTES, OPTIONS, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
  } finally {
    active--;
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${PREFIX}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  // Fixed allowed parameters prevent a malformed stored hash from selecting
  // unbounded memory costs. Unknown accounts still perform the same KDF work.
  const match = encoded?.match(/^scrypt\$131072\$8\$1\$([a-f0-9]{32})\$([a-f0-9]{128})$/);
  const salt = match ? Buffer.from(match[1]!, "hex") : Buffer.alloc(16);
  const expected = match ? Buffer.from(match[2]!, "hex") : Buffer.alloc(HASH_BYTES);
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected) && Boolean(match);
}
