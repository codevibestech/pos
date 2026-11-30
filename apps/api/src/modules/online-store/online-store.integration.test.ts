import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import {
  onlineStoreSettingsResponseSchema,
  storefrontCatalogResponseSchema,
  type PatchOnlineStoreInput,
} from "@pos/contracts";
import { uuidv7 } from "uuidv7";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const settingsPath = "/businesses/current/online-store";

test(
  "online store publication and public catalogue with real PostgreSQL",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";

    const { createApp } = await import("../../app.ts");
    const { closeDb, db, pool } = await import("../../db/client.ts");
    const { withTenant } = await import("../../db/tenant.ts");
    const { items, itemCategories, stockMovements } = await import("../../db/schema/index.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
    const { sql } = await import("drizzle-orm");
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await closeDb();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;

    async function call(path: string, token?: string, body?: unknown, method = "GET") {
      const response = await fetch(base + path, {
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: (await response.json()) as unknown };
    }
    const register = () =>
      createLegacyTestAccount(
        base,
        `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
        "online store integration password",
      );
    const owner = await register();
    const manager = await register();
    const a = uuidv7();
    const b = uuidv7();
    for (const [id, name] of [
      [a, "Online A"],
      [b, "Online B"],
    ] as const)
      assert.equal(
        (await call("/account/businesses", owner.accessToken, { id, name }, "POST")).status,
        201,
      );
    await pool.query(
      "insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'manager')",
      [uuidv7(), manager.userId, a],
    );
    const ownerA = await signAccessToken({ sub: owner.userId, biz: a, role: "owner", did: null });
    const ownerB = await signAccessToken({ sub: owner.userId, biz: b, role: "owner", did: null });
    const managerA = await signAccessToken({
      sub: manager.userId,
      biz: a,
      role: "manager",
      did: null,
    });

    const slug = `shop-${uuidv7()}`;
    const publicPath = `/storefronts/${slug}/catalog`;
    const patch = (token: string, request: PatchOnlineStoreInput) =>
      call(settingsPath, token, request, "PATCH");
    const changes = (
      baseVersion: number,
      values: PatchOnlineStoreInput["changes"],
    ): PatchOnlineStoreInput => ({ baseVersion, changes: values, mutationId: uuidv7() });

    assert.equal((await call(settingsPath)).status, 401);
    assert.equal((await call(settingsPath, owner.accessToken)).status, 403);
    assert.equal((await call(publicPath)).status, 404);
    const fresh = onlineStoreSettingsResponseSchema.parse(
      (await call(settingsPath, managerA)).data,
    ).onlineStore;
    assert.equal(fresh.version, 0);
    assert.equal(fresh.published, false);
    assert.equal(fresh.slug, null);
    assert.equal((await patch(managerA, changes(0, { slug }))).status, 403);
    assert.equal((await patch(ownerA, changes(0, { published: true }))).status, 400);

    const first = changes(0, { slug: slug.toUpperCase(), published: true, tagline: "On the web" });
    const publication = await patch(ownerA, first);
    assert.equal(publication.status, 200);
    assert.equal(onlineStoreSettingsResponseSchema.parse(publication.data).onlineStore.slug, slug);
    assert.deepEqual(await patch(ownerA, first), publication);
    assert.equal((await patch(ownerA, changes(0, { tagline: "stale" }))).status, 409);
    assert.equal((await patch(ownerB, changes(0, { slug }))).status, 409);
    assert.equal(
      onlineStoreSettingsResponseSchema.parse((await call(settingsPath, ownerB)).data).onlineStore
        .version,
      0,
    );

    const categoryId = uuidv7();
    const riceId = uuidv7();
    await withTenant(a, async (tx) => {
      await tx.insert(itemCategories).values({ id: categoryId, businessId: a, name: "Groceries" });
      await tx.insert(items).values([
        {
          id: riceId,
          businessId: a,
          name: "Brown Rice",
          categoryId,
          showInOnlineStore: true,
          salePricePaise: 9000,
          purchasePricePaise: 4321,
          priceIsInclusive: 1,
          sku: "internal",
        },
        { id: uuidv7(), businessId: a, name: "Empty Rice", showInOnlineStore: true },
        {
          id: uuidv7(),
          businessId: a,
          name: "Rice delivery",
          type: "service",
          showInOnlineStore: true,
        },
        { id: uuidv7(), businessId: a, name: "Hidden Rice" },
        {
          id: uuidv7(),
          businessId: a,
          name: "Archived Rice",
          showInOnlineStore: true,
          deletedAt: new Date(),
        },
      ]);
      await tx.insert(stockMovements).values({
        id: uuidv7(),
        businessId: a,
        itemId: riceId,
        reason: "opening",
        qtyMilli: 2000,
      });
    });
    await withTenant(b, (tx) =>
      tx.insert(items).values({
        id: uuidv7(),
        businessId: b,
        name: "Cross-business Rice",
        showInOnlineStore: true,
      }),
    );

    const readCatalog = async (query = "") => {
      const result = await call(publicPath + query);
      assert.equal(result.status, 200, JSON.stringify(result.data));
      return storefrontCatalogResponseSchema.parse(result.data);
    };
    const firstPage = await readCatalog("?q=RICE&limit=2");
    assert.equal(firstPage.store.name, "Online A");
    assert.equal(firstPage.store.phone, null);
    assert.deepEqual(
      firstPage.items.map((item) => [item.name, item.inStock]),
      [
        ["Brown Rice", true],
        ["Empty Rice", false],
      ],
    );
    assert.deepEqual(firstPage.items[0]?.category, { id: categoryId, name: "Groceries" });
    assert.deepEqual(firstPage.categories, [{ id: categoryId, name: "Groceries" }]);
    assert.equal(firstPage.items[0]?.priceIsInclusive, true);
    assert.equal(firstPage.nextOffset, 2);
    assert.deepEqual(
      (await readCatalog("?q=RICE&limit=2&offset=2")).items.map((item) => [
        item.name,
        item.inStock,
      ]),
      [["Rice delivery", null]],
    );
    assert.deepEqual(
      (await readCatalog(`?categoryId=${categoryId}`)).items.map((item) => item.id),
      [riceId],
    );
    assert.deepEqual((await readCatalog("?q=%25")).items, []);
    assert.equal((await call(publicPath + "?limit=101")).status, 400);
    assert.equal((await call(publicPath + "?q=%00")).status, 400);

    const hide = await patch(
      ownerA,
      changes(1, { hideOutOfStock: true, limitOrdersToStock: false }),
    );
    assert.equal(hide.status, 200);
    assert.deepEqual(
      (await readCatalog()).items.map((item) => item.name),
      ["Brown Rice", "Rice delivery"],
    );

    assert.equal(
      (await patch(ownerB, changes(0, { slug: `other-${slug}`, published: true }))).status,
      200,
    );
    await db.transaction(async (tx) => {
      const withoutScope = await tx.execute(sql`select business_id from business_online_stores`);
      assert.deepEqual(withoutScope.rows, []);
      await tx.execute(sql`select set_config('app.public_store_slug', ${slug}, true)`);
      const publicOnly = await tx.execute(sql`select business_id from business_online_stores`);
      assert.deepEqual(publicOnly.rows, [{ business_id: a }]);
      const update = await tx.execute(sql`update business_online_stores set published = false`);
      assert.equal(update.rowCount, 0);
    });

    const next = await patch(ownerA, changes(2, { published: false }));
    assert.equal(next.status, 200);
    assert.equal((await call(publicPath)).status, 404);
    assert.equal((await patch(ownerB, changes(1, { slug }))).status, 409);
    assert.equal((await patch(ownerA, changes(3, { slug: null }))).status, 200);
    assert.equal((await patch(ownerB, changes(1, { slug }))).status, 200);
    const moved = await readCatalog();
    assert.equal(moved.store.name, "Online B");
    assert.deepEqual(
      moved.items.map((item) => item.name),
      ["Cross-business Rice"],
    );

    const sync = await withTenant(a, (tx) =>
      tx.execute(sql`
    select version, payload from sync_log where entity = 'online-store' order by seq
  `),
    );
    assert.deepEqual(sync.rows, [
      { version: 1, payload: { slug, published: true } },
      { version: 2, payload: { slug, published: true } },
      { version: 3, payload: { slug, published: false } },
      { version: 4, payload: { slug: null, published: false } },
    ]);
  },
);
