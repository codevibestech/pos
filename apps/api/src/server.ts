import { createApp } from "./app.ts";
import { closeDb, verifyDatabaseRole } from "./db/client.ts";
import { env } from "./env.ts";

await verifyDatabaseRole();
const server = createApp().listen(env.PORT, () => {
  console.log(`api listening on :${env.PORT} (${env.NODE_ENV})`);
});

// Finish in-flight requests and release the pool before exiting, so a deploy
// does not kill a half-written invoice transaction.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  });
}
