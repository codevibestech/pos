import { sql } from "drizzle-orm";

import type { Tx } from "../client.ts";
import { passwordAttempts } from "../schema/auth.ts";

export const PASSWORD_ATTEMPT_LIMIT = 10;

export async function selectBusiness(tx: Tx, businessId: string): Promise<void> {
  await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
}

export async function lockOtpPhone(tx: Tx, phone: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`otp:${phone}`}, 0))`);
}

/** Increment in its own committed transaction, including for unknown users. */
export async function recordPasswordAttempt(tx: Tx, phone: string): Promise<number> {
  const expired = sql`${passwordAttempts.windowStartedAt} <= now() - interval '15 minutes'`;
  const [row] = await tx.insert(passwordAttempts).values({ phone })
    .onConflictDoUpdate({
      target: passwordAttempts.phone,
      set: {
        attempts: sql`case when ${expired} then 1 else ${passwordAttempts.attempts} + 1 end`,
        windowStartedAt: sql`case when ${expired} then now() else ${passwordAttempts.windowStartedAt} end`,
      },
    }).returning({ attempts: passwordAttempts.attempts });
  if (!row) throw new Error("password attempt was not recorded");
  return row.attempts;
}
