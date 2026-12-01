import {
  itemSerialQuerySchema,
  itemSerialOpeningSchema,
  itemBatchListQuerySchema,
  itemBatchMutationSchema,
  adjustStockSchema,
  apiRoutes,
  createGodownSchema,
  emptyQuerySchema,
  inventorySearchQuerySchema,
  openingStockSchema,
  patchGodownSchema,
  stockBalanceQuerySchema,
  stockHistoryQuerySchema,
  transferStockSchema,
} from "@pos/contracts";
import { Router } from "express";
import { requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { uuidParam, validateBody, validateQuery } from "../../http/validate.ts";
import { listItemSerials, postSerialOpening } from "./item-serials.service.ts";
import * as service from "./inventory.service.ts";

export const inventoryRouter: Router = Router();
const routes = apiRoutes.inventory;
const owner = requireRole("owner");

inventoryRouter.get(routes.catalog, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.listItems(requireContext(req)));
});
inventoryRouter.get(routes.search, validateQuery(inventorySearchQuerySchema), async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await service.searchItems(requireContext(req), req.query));
});
inventoryRouter.get(routes.godowns, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.listGodowns(requireContext(req)));
});
inventoryRouter.post(
  routes.godowns,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(createGodownSchema),
  async (req, res) => {
    res.status(201).json(await service.createGodown(requireContext(req), req.body));
  },
);
inventoryRouter.patch(
  routes.godown,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(patchGodownSchema),
  async (req, res) => {
    res.json(
      await service.patchGodown(requireContext(req), uuidParam(req).toLowerCase(), req.body),
    );
  },
);
inventoryRouter.get(routes.balances, async (req, res) => {
  res.json(await service.balances(requireContext(req), stockBalanceQuerySchema.parse(req.query)));
});
inventoryRouter.get(routes.history, async (req, res) => {
  res.json(await service.history(requireContext(req), stockHistoryQuerySchema.parse(req.query)));
});
inventoryRouter.post(
  routes.opening,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(openingStockSchema),
  async (req, res) => {
    res.status(201).json(await service.recordStock(requireContext(req), req.body, true));
  },
);
inventoryRouter.post(
  routes.adjustment,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(adjustStockSchema),
  async (req, res) => {
    res.status(201).json(await service.recordStock(requireContext(req), req.body, false));
  },
);
inventoryRouter.post(
  routes.transfer,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(transferStockSchema),
  async (req, res) => {
    res.status(201).json(await service.transfer(requireContext(req), req.body));
  },
);

inventoryRouter.get(routes.batches, async (req, res) => {
  res.json(
    await service.listBatches(requireContext(req), itemBatchListQuerySchema.parse(req.query)),
  );
});
inventoryRouter.post(
  routes.batches,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(itemBatchMutationSchema),
  async (req, res) => {
    res.status(201).json(await service.mutateBatch(requireContext(req), req.body));
  },
);

inventoryRouter.get(routes.serials, async (req, res) => {
  res.json(await listItemSerials(requireContext(req), itemSerialQuerySchema.parse(req.query)));
});
inventoryRouter.post(
  routes.serials,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(itemSerialOpeningSchema),
  async (req, res) => {
    res.status(201).json(await postSerialOpening(requireContext(req), req.body));
  },
);
