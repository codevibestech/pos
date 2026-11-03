import { apiRoutes, emptyQuerySchema, invoiceSettingsCatalogs, patchInvoiceSettingsSchema } from "@pos/contracts";
import { Router } from "express";
import { authenticate, authenticateAccount, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import { getInvoiceSettings, patchInvoiceSettings } from "./invoice-settings.service.ts";

export const invoiceSettingsRouter: Router = Router();
invoiceSettingsRouter.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
invoiceSettingsRouter.get(apiRoutes.businesses.invoiceSettingsCatalogs, authenticateAccount, validateQuery(emptyQuerySchema), (_req, res) => {
  res.json(invoiceSettingsCatalogs);
});
invoiceSettingsRouter.get(apiRoutes.businesses.invoiceSettings, authenticate, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await getInvoiceSettings(requireContext(req)));
});
invoiceSettingsRouter.patch(apiRoutes.businesses.invoiceSettings, authenticate, requireRole("owner"),
  validateQuery(emptyQuerySchema), validateBody(patchInvoiceSettingsSchema), async (req, res) => {
    res.json(await patchInvoiceSettings(requireContext(req), req.body));
  });
