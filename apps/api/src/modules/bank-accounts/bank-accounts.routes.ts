import {
  apiRoutes, archiveBankAccountSchema, bankAccountsQuerySchema, createBankAccountSchema,
  emptyQuerySchema, patchBankAccountSchema,
} from "@pos/contracts";
import { Router } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { uuidParam, validateBody, validateQuery } from "../../http/validate.ts";
import * as service from "./bank-accounts.service.ts";

export const bankAccountsRouter: Router = Router();
bankAccountsRouter.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
bankAccountsRouter.use(authenticate);
bankAccountsRouter.get(apiRoutes.bankAccounts.collection, validateQuery(bankAccountsQuerySchema), async (req, res) => {
  // validateQuery validates before this pure interpretation; it does not trust
  // JavaScript's Boolean("false") conversion for a query string.
  const query = bankAccountsQuerySchema.parse(req.query);
  res.json(await service.listBankAccounts(requireContext(req), query.includeArchived === "true"));
});
bankAccountsRouter.get(apiRoutes.bankAccounts.paymentQr, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.getBankAccountPaymentQr(requireContext(req), uuidParam(req)));
});
bankAccountsRouter.get(apiRoutes.bankAccounts.byId, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.getBankAccount(requireContext(req), uuidParam(req)));
});
bankAccountsRouter.post(apiRoutes.bankAccounts.collection, requireRole("owner"), validateQuery(emptyQuerySchema), validateBody(createBankAccountSchema), async (req, res) => {
  res.status(201).json(await service.createBankAccount(requireContext(req), req.body));
});
bankAccountsRouter.patch(apiRoutes.bankAccounts.byId, requireRole("owner"), validateQuery(emptyQuerySchema), validateBody(patchBankAccountSchema), async (req, res) => {
  res.json(await service.patchBankAccount(requireContext(req), uuidParam(req), req.body));
});
bankAccountsRouter.post(apiRoutes.bankAccounts.archive, requireRole("owner"), validateQuery(emptyQuerySchema), validateBody(archiveBankAccountSchema), async (req, res) => {
  res.json(await service.archiveBankAccount(requireContext(req), uuidParam(req), req.body));
});
bankAccountsRouter.post(apiRoutes.bankAccounts.restore, requireRole("owner"), validateQuery(emptyQuerySchema), validateBody(archiveBankAccountSchema), async (req, res) => {
  res.json(await service.restoreBankAccount(requireContext(req), uuidParam(req), req.body));
});
