import { apiRoutes, emptyQuerySchema, patchItemSettingsSchema } from "@pos/contracts";
import { Router } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import { getItemSettings, patchItemSettings } from "./item-settings.service.ts";

export const itemSettingsRouter: Router = Router();
const path = apiRoutes.businesses.itemSettings;

itemSettingsRouter.get(path, authenticate, validateQuery(emptyQuerySchema), async (req, res) => {
  res.set("Cache-Control", "no-store").json(await getItemSettings(requireContext(req)));
});

itemSettingsRouter.patch(
  path,
  authenticate,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(patchItemSettingsSchema),
  async (req, res) => {
    res
      .set("Cache-Control", "no-store")
      .json(await patchItemSettings(requireContext(req), req.body));
  },
);
