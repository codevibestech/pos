import { apiRoutes } from "@pos/contracts";
import { Router } from "express";
import { pullQuerySchema } from "@pos/contracts";

import { requireContext } from "../../http/context.ts";
import { pull } from "./sync.service.ts";

export const syncRouter: Router = Router();

syncRouter.get(apiRoutes.sync.pull, async (req, res) => {
  const { since, limit } = pullQuerySchema.parse(req.query);
  res.json(await pull(requireContext(req), since, limit));
});

// POST /sync/push goes here — the mutation queue with applied_mutations for
// idempotency. Left out until the client's outbox format is settled; building
// it against a guess would be worse than not building it.
