import {
  apiRoutes,
  emptyQuerySchema,
  patchOnlineStoreSchema,
  storefrontCatalogQuerySchema,
  storefrontParamsSchema,
} from "@pos/contracts";
import { Router, type RequestHandler } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import { getOnlineStore, getStorefrontCatalog, patchOnlineStore } from "./online-store.service.ts";

export const onlineStoreRouter: Router = Router();
export const storefrontRouter: Router = Router();

const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};

onlineStoreRouter.get(
  apiRoutes.businesses.onlineStore,
  noStore,
  authenticate,
  validateQuery(emptyQuerySchema),
  async (req, res) => {
    res.json(await getOnlineStore(requireContext(req)));
  },
);

onlineStoreRouter.patch(
  apiRoutes.businesses.onlineStore,
  noStore,
  authenticate,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(patchOnlineStoreSchema),
  async (req, res) => {
    res.json(await patchOnlineStore(requireContext(req), req.body));
  },
);

storefrontRouter.get(apiRoutes.storefronts.catalog, noStore, async (req, res) => {
  const { slug } = storefrontParamsSchema.parse(req.params);
  const query = storefrontCatalogQuerySchema.parse(req.query);
  res.json(await getStorefrontCatalog(slug, query));
});
