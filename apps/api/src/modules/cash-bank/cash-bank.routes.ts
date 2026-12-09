import { apiRoutes, cashBankStatementQuerySchema, createCashBankEntrySchema, emptyQuerySchema } from "@pos/contracts";
import { Router } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import { createCashBankEntry, getCashBankStatement, getCashBankSummary } from "./cash-bank.service.ts";

const paths = apiRoutes.cashBank;
const owner = requireRole("owner");
export const cashBankRouter: Router = Router();
cashBankRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, authenticate, owner);

// Owner-only: balances and statements show the business's money position.
cashBankRouter.get(paths.summary, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await getCashBankSummary(requireContext(req)));
});
cashBankRouter.get(paths.statement, validateQuery(cashBankStatementQuerySchema), async (req, res) => {
  res.json(await getCashBankStatement(requireContext(req), cashBankStatementQuerySchema.parse(req.query)));
});
cashBankRouter.post(paths.entries, validateQuery(emptyQuerySchema), validateBody(createCashBankEntrySchema), async (req, res) => {
  res.status(201).json(await createCashBankEntry(requireContext(req), req.body));
});
