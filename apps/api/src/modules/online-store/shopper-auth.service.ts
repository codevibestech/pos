import {
  shopperLoginSchema,
  shopperRegisterSchema,
  shopperSessionSchema,
  uuidSchema,
  type ShopperLoginInput,
  type ShopperRegisterInput,
} from "@pos/contracts";
import { and, eq, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { onlineShopperAttempts, onlineShoppers } from "../../db/schema/online-orders.ts";
import { AppError, conflict, unauthorized } from "../../http/errors.ts";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { withPublishedStore } from "./storefront-context.ts";
import { issueStoreToken, readStoreToken, shopperRateKey } from "./storefront-tokens.ts";

const sessionSeconds = 3600;
const rateWindowMs = 15 * 60 * 1000;

async function findShopperForSignIn(slug: string, phone: string) {
  const result = await withPublishedStore(slug, true, async (tx, store) => {
    const now = new Date();
    const cutoff = new Date(now.getTime() - rateWindowMs);
    const attempts = onlineShopperAttempts;
    await tx
      .delete(attempts)
      .where(and(eq(attempts.businessId, store.businessId), lt(attempts.windowStartedAt, cutoff)));
    // The same tenant lock serializes the global and per-phone budgets. Check
    // the global budget first to bound the number of per-phone rows created.
    for (const [key, max] of [
      ["store", 200],
      [shopperRateKey(store.businessId, phone), 8],
    ] as const) {
      const [row] = await tx
        .select({ attempts: attempts.attempts })
        .from(attempts)
        .where(and(eq(attempts.businessId, store.businessId), eq(attempts.key, key)));
      if ((row?.attempts ?? 0) >= max) return null;
      await tx
        .insert(attempts)
        .values({ businessId: store.businessId, key, windowStartedAt: now, attempts: 1 })
        .onConflictDoUpdate({
          target: [attempts.businessId, attempts.key],
          set: { attempts: sql`${attempts.attempts} + 1` },
        });
    }
    const [shopper] = await tx
      .select()
      .from(onlineShoppers)
      .where(and(eq(onlineShoppers.businessId, store.businessId), eq(onlineShoppers.phone, phone)));
    return { businessId: store.businessId, shopper };
  });
  if (!result)
    throw new AppError(429, "too_many_requests", "Try again after the sign-in limit resets");
  return result;
}

async function startSession(shopperId: string, businessId: string) {
  return shopperSessionSchema.parse(
    await issueStoreToken("shopper-session", shopperId, businessId, sessionSeconds),
  );
}

export async function registerShopper(slug: string, input: ShopperRegisterInput) {
  const request = shopperRegisterSchema.parse(input);
  const { businessId, shopper } = await findShopperForSignIn(slug, request.phone);
  if (shopper) throw conflict("A shopper account already exists for this phone at this store");
  const passwordHash = await hashPassword(request.password);
  return withPublishedStore(slug, true, async (tx, store) => {
    if (store.businessId !== businessId) throw conflict("Store changed during registration; retry");
    const id = uuidv7();
    const [created] = await tx
      .insert(onlineShoppers)
      .values({ id, businessId, phone: request.phone, passwordHash })
      .onConflictDoNothing({ target: [onlineShoppers.businessId, onlineShoppers.phone] })
      .returning({ id: onlineShoppers.id });
    if (!created) throw conflict("A shopper account already exists for this phone at this store");
    return startSession(id, businessId);
  });
}

export async function loginShopper(slug: string, input: ShopperLoginInput) {
  const request = shopperLoginSchema.parse(input);
  const { shopper, businessId } = await findShopperForSignIn(slug, request.phone);
  const valid = await verifyPassword(request.password, shopper?.passwordHash ?? null);
  if (!shopper || !valid) throw unauthorized("Invalid phone or password");
  return startSession(shopper.id, businessId);
}

export async function authenticateShopper(header: string | undefined) {
  if (!header?.startsWith("Bearer ") || header.length > 4103)
    throw unauthorized("Shopper sign-in required");
  const session = await readStoreToken(header.slice(7).trim(), "shopper-session");
  if (!session || !uuidSchema.safeParse(session.subject).success)
    throw unauthorized("Shopper sign-in expired or invalid");
  return session;
}
export type VerifiedStorefrontSession = Awaited<ReturnType<typeof authenticateShopper>>;

export async function requireShopper(
  tx: Tx,
  businessId: string,
  session: VerifiedStorefrontSession,
) {
  if (session.businessId !== businessId) throw unauthorized("Sign in to this storefront");
  const [shopper] = await tx
    .select({ id: onlineShoppers.id, phone: onlineShoppers.phone })
    .from(onlineShoppers)
    .where(and(eq(onlineShoppers.businessId, businessId), eq(onlineShoppers.id, session.subject)));
  if (!shopper) throw unauthorized("Shopper sign-in expired or invalid");
  return shopper;
}
