import { apiRoutes } from "@pos/contracts";
import { Router } from "express";

import { requireContext } from "../../http/context.ts";
import { uuidParam, validateBody } from "../../http/validate.ts";
import { createItemSchema, updateItemSchema } from "@pos/contracts";
import * as service from "./items.service.ts";

export const itemsRouter: Router = Router();

itemsRouter.get(apiRoutes.items.collection, async (req, res) => {
  res.json({ items: await service.listItems(requireContext(req)) });
});

itemsRouter.post(apiRoutes.items.collection, validateBody(createItemSchema), async (req, res) => {
  res.status(201).json({ item: await service.createItem(requireContext(req), req.body) });
});

itemsRouter.patch(apiRoutes.items.byId, validateBody(updateItemSchema), async (req, res) => {
  const item = await service.updateItem(requireContext(req), uuidParam(req), req.body);
  res.json({ item });
});

itemsRouter.delete(apiRoutes.items.byId, async (req, res) => {
  await service.deleteItem(requireContext(req), uuidParam(req));
  res.status(204).end();
});
