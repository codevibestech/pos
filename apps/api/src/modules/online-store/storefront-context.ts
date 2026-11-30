import { and, eq, sql } from "drizzle-orm";
import { db, type Tx } from "../../db/client.ts";
import { lockManagedBusiness } from "../../db/queries/manage-users.ts";
import { businessOnlineStores } from "../../db/schema/online-store.ts";
import { notFound } from "../../http/errors.ts";

type Store = typeof businessOnlineStores.$inferSelect;

export function withPublishedStore<T>(
  slug: string,
  write: boolean,
  work: (tx: Tx, store: Store) => Promise<T>,
) {
  return db.transaction(
    async (tx) => {
      await tx.execute(sql`select set_config('app.public_store_slug', ${slug}, true)`);
      const [lookup] = await tx
        .select({ businessId: businessOnlineStores.businessId })
        .from(businessOnlineStores)
        .where(and(eq(businessOnlineStores.slug, slug), eq(businessOnlineStores.published, true)));
      if (!lookup) throw notFound("Storefront is unavailable");

      await tx.execute(sql`select set_config('app.business_id', ${lookup.businessId}, true),
      set_config('app.public_store_slug', '', true)`);
      await lockManagedBusiness(tx, lookup.businessId, write);
      const [store] = await tx
        .select()
        .from(businessOnlineStores)
        .where(
          and(
            eq(businessOnlineStores.businessId, lookup.businessId),
            eq(businessOnlineStores.slug, slug),
            eq(businessOnlineStores.published, true),
          ),
        );
      if (!store) throw notFound("Storefront is unavailable");
      return work(tx, store);
    },
    write ? undefined : { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
