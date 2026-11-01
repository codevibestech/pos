import { Router } from "express";

import {
  authenticate,
  authenticateAccount,
  requireRole,
} from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import {
  apiRoutes,
  emptyQuerySchema,
  patchBusinessSchema,
  businessCatalogs,
} from "@pos/contracts";
import {
  getBusinessProfile,
  patchBusinessProfile,
} from "./businesses.service.ts";

export const businessesRouter: Router = Router();
businessesRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
businessesRouter.get(
  apiRoutes.businesses.catalogs,
  authenticateAccount,
  validateQuery(emptyQuerySchema),
  (_req, res) => {
    res.json(businessCatalogs);
  },
);
businessesRouter.get(
  apiRoutes.businesses.current,
  authenticate,
  validateQuery(emptyQuerySchema),
  async (req, res) => {
    res.json(await getBusinessProfile(requireContext(req)));
  },
);
businessesRouter.patch(
  apiRoutes.businesses.current,
  authenticate,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(patchBusinessSchema),
  async (req, res) => {
    res.json(await patchBusinessProfile(requireContext(req), req.body));
  },
);
