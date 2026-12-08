import { apiRoutes, pullQuerySchema, startDownloadSchema, downloadPageQuerySchema, emptyQuerySchema, uploadBatchSchema } from "@pos/contracts";
import { Router } from "express";

import { requireContext } from "../../http/context.ts";
import { pull } from "./sync.service.ts";
import { startDownload, downloadPage } from './download.service.ts';
import { validateBody, validateQuery, uuidParam } from '../../http/validate.ts';
import { uploadWorkspace, workspaceCommandResult } from './upload.service.ts';

export const syncRouter: Router = Router();
syncRouter.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
syncRouter.post(apiRoutes.sync.push, validateQuery(emptyQuerySchema), validateBody(uploadBatchSchema), async (req, res) => {
  res.json(await uploadWorkspace(requireContext(req), req.body));
});
syncRouter.get(apiRoutes.sync.command, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await workspaceCommandResult(requireContext(req), uuidParam(req, 'mutationId')));
});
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
