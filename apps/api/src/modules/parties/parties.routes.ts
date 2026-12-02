import {
  partySummaryQuerySchema, partyLedgerQuerySchema, partyBalanceQuerySchema, apiRoutes, createPartyDefinitionSchema, createPartyOpeningEntrySchema, createPartySchema, emptyQuerySchema, partiesQuerySchema,
  partyDefinitionsQuerySchema, partyMutationSchema, patchPartySchema, renamePartyDefinitionSchema,
  setPartyBankDetailsSchema, type PartyDefinitionKind,
} from "@pos/contracts";
import { Router } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { uuidParam, validateBody, validateQuery } from "../../http/validate.ts";
import * as definitions from "./party-definitions.service.ts";
import { getPartyBalance, getPartyLedger } from "../transactions/transactions.service.ts";
import * as parties from "./parties.service.ts";

function partyRouter(): Router {
  const router = Router();
  router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  router.use(authenticate);
  return router;
}

function definitionRouter(kind: PartyDefinitionKind): Router {
  const router = partyRouter();
  const paths = kind === "category" ? apiRoutes.partyCategories : apiRoutes.partyCustomFields;
  const owner = requireRole("owner");
  router.get(paths.collection, async (req, res) => {
    res.json(await definitions.listPartyDefinitions(requireContext(req), kind, partyDefinitionsQuerySchema.parse(req.query)));
  });
  router.post(paths.collection, owner, validateQuery(emptyQuerySchema), validateBody(createPartyDefinitionSchema), async (req, res) => {
    res.status(201).json(await definitions.createPartyDefinition(requireContext(req), kind, req.body));
  });
  router.patch(paths.byId, owner, validateQuery(emptyQuerySchema), validateBody(renamePartyDefinitionSchema), async (req, res) => {
    res.json(await definitions.renamePartyDefinition(requireContext(req), kind, uuidParam(req).toLowerCase(), req.body));
  });
  for (const operation of ["archive", "restore"] as const) {
    router.post(paths[operation], owner, validateQuery(emptyQuerySchema), validateBody(partyMutationSchema), async (req, res) => {
      res.json(await definitions.setPartyDefinitionArchived(requireContext(req), kind, uuidParam(req).toLowerCase(), req.body, operation === "archive"));
    });
  }
  return router;
}

export const partyCategoriesRouter = definitionRouter("category");
export const partyCustomFieldsRouter = definitionRouter("custom-field");
export const partiesRouter: Router = partyRouter();
const paths = apiRoutes.parties;
const owner = requireRole("owner");

partiesRouter.get(paths.collection, async (req, res) => {
  res.json(await parties.listParties(requireContext(req), partiesQuerySchema.parse(req.query)));
});
partiesRouter.post(paths.collection, owner, validateQuery(emptyQuerySchema), validateBody(createPartySchema), async (req, res) => {
  res.status(201).json(await parties.createParty(requireContext(req), req.body));
});
// Literal summary must be registered before /:id.
partiesRouter.get(paths.summary, validateQuery(partySummaryQuerySchema), async (req, res) => {
  res.json(await parties.getPartySummary(requireContext(req), req.query));
});
partiesRouter.get(paths.byId, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await parties.getParty(requireContext(req), uuidParam(req).toLowerCase()));
});
partiesRouter.post(paths.openingEntry, owner, validateQuery(emptyQuerySchema), validateBody(createPartyOpeningEntrySchema), async (req, res) => {
  res.json(await parties.createPartyOpeningEntry(requireContext(req), uuidParam(req).toLowerCase(), req.body));
});
partiesRouter.patch(paths.byId, owner, validateQuery(emptyQuerySchema), validateBody(patchPartySchema), async (req, res) => {
  res.json(await parties.patchParty(requireContext(req), uuidParam(req).toLowerCase(), req.body));
});
for (const operation of ["archive", "restore"] as const) {
  partiesRouter.post(paths[operation], owner, validateQuery(emptyQuerySchema), validateBody(partyMutationSchema), async (req, res) => {
    res.json(await parties.setPartyArchived(requireContext(req), uuidParam(req).toLowerCase(), req.body, operation === "archive"));
  });
}
partiesRouter.get(paths.bankDetails, owner, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await parties.getPartyBankDetails(requireContext(req), uuidParam(req).toLowerCase()));
});
partiesRouter.patch(paths.bankDetails, owner, validateQuery(emptyQuerySchema), validateBody(setPartyBankDetailsSchema), async (req, res) => {
  res.json(await parties.setPartyBankDetails(requireContext(req), uuidParam(req).toLowerCase(), req.body));
});

partiesRouter.get(paths.balance, validateQuery(partyBalanceQuerySchema), async (req, res) => {
  res.json(await getPartyBalance(requireContext(req), uuidParam(req).toLowerCase(), req.query));
});

partiesRouter.get(paths.ledger, validateQuery(partyLedgerQuerySchema), async (req, res) => {
  res.json(await getPartyLedger(requireContext(req), uuidParam(req).toLowerCase(), req.query));
});
