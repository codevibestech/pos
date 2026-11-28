import {
  apiRoutes,
  reviseInvoiceSchema,
  invoiceHistoryQuerySchema,
  previewInvoiceSchema,
  allocatePaymentSchema,
  cancelTransactionSchema,
  createTransactionPaymentSchema,
  createTransactionReturnSchema,
  createTransactionSchema,
  emptyQuerySchema,
  transactionsQuerySchema,
} from "@pos/contracts";
import { Router, type Request, type Response } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { badRequest } from "../../http/errors.ts";
import { uuidParam, validateBody, validateQuery } from "../../http/validate.ts";
import { previewInvoice } from "./invoice-draft.service.ts";
import * as service from "./transactions.service.ts";

export const transactionsRouter: Router = Router();
transactionsRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
transactionsRouter.use(authenticate);
const paths = apiRoutes.transactions;
const owner = requireRole("owner");
function financialHandler(handler: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (error instanceof RangeError) throw badRequest(error.message);
      throw error;
    }
  };
}
transactionsRouter.get(
  paths.collection,
  validateQuery(transactionsQuerySchema),
  financialHandler(async (req, res) => {
    res.json(await service.listTransactions(requireContext(req), req.query));
  }),
);
transactionsRouter.post(
  paths.preview,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(previewInvoiceSchema),
  financialHandler(async (req, res) => {
    res.json(await previewInvoice(requireContext(req), req.body));
  }),
);
transactionsRouter.post(
  paths.collection,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(createTransactionSchema),
  financialHandler(async (req, res) => {
    res.status(201).json(await service.createTransaction(requireContext(req), req.body));
  }),
);
transactionsRouter.post(
  paths.returns,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(createTransactionReturnSchema),
  financialHandler(async (req, res) => {
    res.status(201).json(await service.createReturn(requireContext(req), req.body));
  }),
);
transactionsRouter.post(
  paths.payments,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(createTransactionPaymentSchema),
  financialHandler(async (req, res) => {
    res.status(201).json(await service.createPayment(requireContext(req), req.body));
  }),
);
transactionsRouter.get(
  paths.byId,
  validateQuery(emptyQuerySchema),
  financialHandler(async (req, res) => {
    res.json(await service.getTransaction(requireContext(req), uuidParam(req).toLowerCase()));
  }),
);
transactionsRouter.post(
  paths.allocations,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(allocatePaymentSchema),
  financialHandler(async (req, res) => {
    res.json(
      await service.allocatePayment(requireContext(req), uuidParam(req).toLowerCase(), req.body),
    );
  }),
);
transactionsRouter.post(
  paths.cancel,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(cancelTransactionSchema),
  financialHandler(async (req, res) => {
    res.json(
      await service.cancelTransaction(requireContext(req), uuidParam(req).toLowerCase(), req.body),
    );
  }),
);

transactionsRouter.post(
  paths.revisions,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(reviseInvoiceSchema),
  financialHandler(async (req, res) => {
    res
      .status(201)
      .json(
        await service.reviseInvoice(requireContext(req), uuidParam(req).toLowerCase(), req.body),
      );
  }),
);
transactionsRouter.get(
  paths.revisions,
  validateQuery(invoiceHistoryQuerySchema),
  financialHandler(async (req, res) => {
    res.json(
      await service.invoiceHistory(requireContext(req), uuidParam(req).toLowerCase(), req.query),
    );
  }),
);
