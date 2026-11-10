import { db, type Tx } from "./client.ts";

/**
 * Runs `fn` in a transaction WITHOUT a tenant set.
 *
 * This exists for exactly two things:
 *   1. authentication and self-only account profile reads/updates — a user exists before any business does, and membership
 *      lookups are inherently cross-business
 *   2. creating a business at signup, where the tenant does not exist yet
 *
 * Every other query in this codebase goes through `withTenant`. If you are
 * reaching for this from a feature module, you are about to bypass tenant
 * isolation — stop and use withTenant instead.
 *
 * It is a separate, deliberately awkward name so that it stands out in review
 * and in a grep.
 */
export function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}
