import { z } from "zod";

// Run with the intended apps/api/.env and an explicit list of legacy business
// IDs. Do not enumerate tenants through an RLS bypass or guess a database URL.
const ids = z.array(z.string().uuid()).min(1).parse(process.argv.slice(2));
const { publishLegacyBusinessProfile } = await import("../src/modules/businesses/businesses.service.ts");
const { closeDb } = await import("../src/db/client.ts");
try {
  for (const id of new Set(ids)) {
    const result = await publishLegacyBusinessProfile(id);
    console.log(`${id}: ${result.published ? "published" : "already published"}`);
  }
} finally {
  await closeDb();
}
