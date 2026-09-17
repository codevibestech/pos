import { Router } from "express";
import { z } from "zod";

import { requireContext } from "../../http/context.ts";
import { MAX_PULL, pull } from "./sync.service.ts";

export const syncRouter: Router = Router();

const pullQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().positive().max(MAX_PULL).default(MAX_PULL),
});

syncRouter.get("/pull", async (req, res) => {
  const { since, limit } = pullQuery.parse(req.query);
  res.json(await pull(requireContext(req), since, limit));
});

// POST /sync/push goes here — the mutation queue with applied_mutations for
// idempotency. Left out until the client's outbox format is settled; building
// it against a guess would be worse than not building it.
