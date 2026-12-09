import { staffRouter } from "./modules/staff/staff.routes.ts";
import { quotationsRouter } from "./modules/quotations/quotations.routes.ts";
import { cashBankRouter } from "./modules/cash-bank/cash-bank.routes.ts";
import { apiRoutes, apiPath } from "@pos/contracts";
import express, { type Express } from "express";
import swaggerUi from "swagger-ui-express";

import { authenticate } from "./http/auth.ts";
import { env } from "./env.ts";
import { errorHandler, notFoundHandler } from "./http/errors.ts";
import { buildOpenApiDocument } from "./http/openapi.ts";
import { accountRouter, authRouter } from "./modules/auth/auth.routes.ts";
import { inventoryRouter } from "./modules/inventory/inventory.routes.ts";
import { itemSettingsRouter } from "./modules/items/item-settings.routes.ts";
import { itemsRouter } from "./modules/items/items.routes.ts";
import { syncRouter } from "./modules/sync/sync.routes.ts";
import { businessesRouter } from "./modules/businesses/businesses.routes.ts";
import { merchantOrdersRouter, shopperRouter } from "./modules/online-store/online-orders.routes.ts";
import { onlineStoreRouter, storefrontRouter } from "./modules/online-store/online-store.routes.ts";
import { invoiceSettingsRouter } from "./modules/invoice-settings/invoice-settings.routes.ts";
import { bankAccountsRouter } from "./modules/bank-accounts/bank-accounts.routes.ts";
import { manageUsersRouter, accountInvitationsRouter } from "./modules/manage-users/manage-users.routes.ts";
import { partiesRouter, partyCategoriesRouter, partyCustomFieldsRouter } from "./modules/parties/parties.routes.ts";
import { reportsRouter } from "./modules/reports/reports.routes.ts";
import { transactionsRouter } from "./modules/transactions/transactions.routes.ts";
import { pool } from "./db/client.ts";
import cors from "cors"

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "2mb" }));
  app.use(cors());

  // Unauthenticated: used by load balancers and deploy checks.
  app.get(apiPath(apiRoutes.ops, "health"), async (_req, res) => {
    try {
      await pool.query("select 1");
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  // API docs. Off in production: it exposes every route and its shape, and
  // "try it out" points at whatever server is serving it.
  if (env.NODE_ENV !== "production") {
    const spec = buildOpenApiDocument();
    app.get("/openapi.json", (_req, res) => res.json(spec));
    app.use(
      "/docs",
      swaggerUi.serve,
      swaggerUi.setup(spec, {
        customSiteTitle: "POS API",
        swaggerOptions: { persistAuthorization: true, displayRequestDuration: true },
      }),
    );
  }

  // Unauthenticated: signing in is how you get a token in the first place.
  app.use(apiRoutes.auth.base, authRouter);
  app.use(apiRoutes.storefronts.base, storefrontRouter);
  app.use(apiRoutes.storefronts.base, shopperRouter);

  // Authenticated but not tenant-scoped: a new user has no business yet.
  app.use(apiRoutes.account.base, accountRouter);
  app.use(apiRoutes.businesses.base, businessesRouter);
  app.use(apiRoutes.businesses.base, itemSettingsRouter);
  app.use(apiRoutes.businesses.base, invoiceSettingsRouter);
  app.use(apiRoutes.businesses.base, onlineStoreRouter);
  app.use(apiRoutes.bankAccounts.base, bankAccountsRouter);
  app.use(apiRoutes.partyCategories.base, partyCategoriesRouter);
  app.use(apiRoutes.partyCustomFields.base, partyCustomFieldsRouter);
  app.use(apiRoutes.parties.base, partiesRouter);
  app.use(apiRoutes.transactions.base, transactionsRouter);
  app.use(apiRoutes.onlineOrders.base, merchantOrdersRouter);
  app.use(apiRoutes.reports.base, reportsRouter);
  app.use(apiRoutes.staff.base, staffRouter);
  app.use(apiRoutes.quotations.base, quotationsRouter);
  app.use(apiRoutes.cashBank.base, cashBankRouter);
  app.use(apiRoutes.manageUsers.base, manageUsersRouter);
  app.use(apiRoutes.accountInvitations.base, accountInvitationsRouter);

  // Everything below requires a verified token carrying a businessId.
  app.use(authenticate);
  app.use(apiRoutes.items.base, itemsRouter);
  app.use(apiRoutes.inventory.base, inventoryRouter);
  app.use(apiRoutes.sync.base, syncRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
