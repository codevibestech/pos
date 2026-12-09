import {
  apiRoutes,
  cancelQuotationSchema,
  convertQuotationSchema,
  createQuotationSchema,
  emptyQuerySchema,
  quotationIdParamsSchema,
  quotationListQuerySchema,
  updateQuotationSchema,
} from "@pos/contracts";
import { Router } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import { cancelQuotation, convertQuotation, createQuotation, getQuotation, listQuotations, updateQuotation } from "./quotations.service.ts";

const paths = apiRoutes.quotations;
const owner = requireRole("owner");
const quotationId = (params: unknown) => quotationIdParamsSchema.parse(params).quotationId;
export const quotationsRouter: Router = Router();
quotationsRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, authenticate);

// Reads are open to every member, like invoices; writes are owner-only.
quotationsRouter.get(paths.collection, validateQuery(quotationListQuerySchema), async (req, res) => {
  res.json(await listQuotations(requireContext(req), quotationListQuerySchema.parse(req.query)));
});
quotationsRouter.post(paths.collection, owner, validateQuery(emptyQuerySchema), validateBody(createQuotationSchema), async (req, res) => {
  res.status(201).json(await createQuotation(requireContext(req), req.body));
});
quotationsRouter.get(paths.byId, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await getQuotation(requireContext(req), quotationId(req.params)));
});
quotationsRouter.patch(paths.byId, owner, validateQuery(emptyQuerySchema), validateBody(updateQuotationSchema), async (req, res) => {
  res.json(await updateQuotation(requireContext(req), quotationId(req.params), req.body));
});
quotationsRouter.post(paths.cancel, owner, validateQuery(emptyQuerySchema), validateBody(cancelQuotationSchema), async (req, res) => {
  res.json(await cancelQuotation(requireContext(req), quotationId(req.params), req.body));
});
quotationsRouter.post(paths.convert, owner, validateQuery(emptyQuerySchema), validateBody(convertQuotationSchema), async (req, res) => {
  res.json(await convertQuotation(requireContext(req), quotationId(req.params), req.body));
});
