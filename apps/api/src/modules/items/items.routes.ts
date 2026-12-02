import {
  apiRoutes,
  uuidSchema,
  patchItemPricingSchema,
  putItemPartyPriceSchema,
  deleteItemPartyPriceSchema,
  createItemSchema,
  updateItemSchema,
  deleteItemSchema,
  restoreItemSchema,
  createItemCategorySchema,
  updateItemCategorySchema,
  emptyQuerySchema,
} from "@pos/contracts";
import { Router } from "express";

import { requireContext } from "../../http/context.ts";
import { uuidParam, validateBody, validateQuery } from "../../http/validate.ts";
import { requireRole } from "../../http/auth.ts";
import * as pricing from "./item-pricing.service.ts";
import * as categories from "./item-categories.service.ts";
import * as service from "./items.service.ts";

export const itemsRouter: Router = Router();

itemsRouter.get(apiRoutes.items.collection, async (req, res) => {
  res.json({ items: await service.listItems(requireContext(req)) });
});

itemsRouter.post(
  apiRoutes.items.collection,
  requireRole("owner"),
  validateBody(createItemSchema),
  async (req, res) => {
    res.status(201).json(await service.createItem(requireContext(req), req.body));
  },
);

itemsRouter.get(apiRoutes.items.categories, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await categories.listItemCategories(requireContext(req)));
});
itemsRouter.post(
  apiRoutes.items.categories,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(createItemCategorySchema),
  async (req, res) => {
    res.status(201).json(await categories.createItemCategory(requireContext(req), req.body));
  },
);
itemsRouter.patch(
  apiRoutes.items.category,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(updateItemCategorySchema),
  async (req, res) => {
    res.json(
      await categories.updateItemCategory(
        requireContext(req),
        uuidParam(req).toLowerCase(),
        req.body,
      ),
    );
  },
);

itemsRouter.get(apiRoutes.items.activity, validateQuery(emptyQuerySchema), async (req, res) => {
  res.set("Cache-Control", "no-store").json(
    await service.readItemActivity(requireContext(req), uuidParam(req).toLowerCase()),
  );
});

itemsRouter.patch(
  apiRoutes.items.byId,
  requireRole("owner"),
  validateBody(updateItemSchema),
  async (req, res) => {
    res.json(await service.updateItem(requireContext(req), uuidParam(req).toLowerCase(), req.body));
  },
);

itemsRouter.delete(
  apiRoutes.items.byId,
  requireRole("owner"),
  validateBody(deleteItemSchema),
  async (req, res) => {
    await service.deleteItem(requireContext(req), uuidParam(req).toLowerCase(), req.body);
    res.status(204).end();
  },
);

itemsRouter.post(
  apiRoutes.items.restore,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(restoreItemSchema),
  async (req, res) => {
    res.json(await service.restoreItem(requireContext(req), uuidParam(req).toLowerCase(), req.body));
  },
);

itemsRouter.use(apiRoutes.items.pricing, (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
itemsRouter.get(apiRoutes.items.pricing, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await pricing.getItemPricing(requireContext(req), uuidParam(req).toLowerCase()));
});
itemsRouter.patch(
  apiRoutes.items.pricing,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(patchItemPricingSchema),
  async (req, res) => {
    res.json(
      await pricing.patchItemPricing(requireContext(req), uuidParam(req).toLowerCase(), req.body),
    );
  },
);
itemsRouter.put(
  apiRoutes.items.partyPrice,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(putItemPartyPriceSchema),
  async (req, res) => {
    res.json(
      await pricing.putItemPartyPrice(
        requireContext(req),
        uuidParam(req).toLowerCase(),
        uuidSchema.parse(req.params.partyId).toLowerCase(),
        req.body,
      ),
    );
  },
);
itemsRouter.delete(
  apiRoutes.items.partyPrice,
  requireRole("owner"),
  validateQuery(emptyQuerySchema),
  validateBody(deleteItemPartyPriceSchema),
  async (req, res) => {
    res.json(
      await pricing.deleteItemPartyPrice(
        requireContext(req),
        uuidParam(req).toLowerCase(),
        uuidSchema.parse(req.params.partyId).toLowerCase(),
        req.body,
      ),
    );
  },
);
