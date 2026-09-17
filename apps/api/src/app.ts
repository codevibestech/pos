import express, { type Express } from "express";

import { authenticate } from "./http/auth.ts";
import { errorHandler, notFoundHandler } from "./http/errors.ts";
import { accountRouter, authRouter } from "./modules/auth/auth.routes.ts";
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

  // Unauthenticated: signing in is how you get a token in the first place.
  app.use("/auth", authRouter);

  // Authenticated but not tenant-scoped: a new user has no business yet.
  app.use("/account", accountRouter);

  // Everything below requires a verified token carrying a businessId.
  app.use(authenticate);
  app.use("/items", itemsRouter);
  app.use("/sync", syncRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
