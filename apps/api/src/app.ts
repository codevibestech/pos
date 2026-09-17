import express, { type Express } from "express";

import { authenticate } from "./http/auth.ts";
import { errorHandler, notFoundHandler } from "./http/errors.ts";
import { itemsRouter } from "./modules/items/items.routes.ts";
import { syncRouter } from "./modules/sync/sync.routes.ts";
import { pool } from "./db/client.ts";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "2mb" }));

  // Unauthenticated: used by load balancers and deploy checks.
  app.get("/health", async (_req, res) => {
    try {
      await pool.query("select 1");
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  // Everything below is tenant-scoped.
  app.use(authenticate);
  app.use("/items", itemsRouter);
  app.use("/sync", syncRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
