import { apiRoutes, pullQuerySchema, startDownloadSchema, downloadPageQuerySchema, emptyQuerySchema } from "@pos/contracts";
import { Router } from "express";

import { requireContext } from "../../http/context.ts";
import { pull } from "./sync.service.ts";
import { startDownload, downloadPage } from './download.service.ts';
import { validateBody, validateQuery, uuidParam } from '../../http/validate.ts';

export const syncRouter: Router = Router();
syncRouter.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
syncRouter.post(apiRoutes.sync.downloads, validateQuery(emptyQuerySchema), validateBody(startDownloadSchema), async (req, res) => {
  res.json(await startDownload(requireContext(req), req.body));
});
syncRouter.get(apiRoutes.sync.downloadPage, async (req, res) => {
  const { offset } = downloadPageQuerySchema.parse(req.query);
  res.json(await downloadPage(requireContext(req), uuidParam(req, 'downloadId'), offset));
});

syncRouter.get(apiRoutes.sync.pull, async (req, res) => {
  const { since, limit } = pullQuerySchema.parse(req.query);
  res.json(await pull(requireContext(req), since, limit));
});

// POST /sync/push goes here — the mutation queue with applied_mutations for
// idempotency. Left out until the client's outbox format is settled; building
// it against a guess would be worse than not building it.
