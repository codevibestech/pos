import { localCommandValidators as validators, isFinancialCommand, type LocalCommand } from "@pos/contracts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest } from "../../http/errors.ts";
import {
  createParty,
  patchParty,
  createPartyOpeningEntry,
  setPartyArchived,
  setPartyBankDetails,
} from "../parties/parties.service.ts";
import {
  createPartyDefinition,
  renamePartyDefinition,
  setPartyDefinitionArchived,
} from "../parties/party-definitions.service.ts";
import { createItem, updateItem, deleteItem, restoreItem } from "../items/items.service.ts";
import { createItemCategory, updateItemCategory } from "../items/item-categories.service.ts";
import { patchItemSettings } from "../items/item-settings.service.ts";
import {
  patchItemPricing,
  putItemPartyPrice,
  deleteItemPartyPrice,
} from "../items/item-pricing.service.ts";
import {
  createGodown,
  patchGodown,
  recordStock,
  transfer,
  mutateBatch,
} from "../inventory/inventory.service.ts";
import { postSerialOpening } from "../inventory/item-serials.service.ts";
import { patchBusinessProfile } from "../businesses/businesses.service.ts";
import {
  createStaff,
  saveStaffAttendance,
  saveStaffSettings,
  updateStaff,
} from "../staff/staff.service.ts";

import { cancelQuotation, convertQuotation, createQuotation, updateQuotation } from "../quotations/quotations.service.ts";
import { createCashBankEntry } from "../cash-bank/cash-bank.service.ts";
import { dispatchFinancialCommand } from "./upload-financial.ts";

/** Validated domain commands only. Every handler retains its normal checks and replay. */
export function dispatchWorkspaceCommand(
  ctx: RequestContext,
  command: LocalCommand,
): Promise<unknown> {
  const { operation, resourceId: id, payload } = command;
  if (
    ["business.patch", "item-settings.patch", "stock.transfer", "staff.settings"].includes(operation) &&
    id !== ctx.businessId
  )
    throw badRequest("This command must target the selected business");
  if(isFinancialCommand(operation))return dispatchFinancialCommand(ctx, command);
  switch (operation) {
    case "party.create":
      return createParty(ctx, validators[operation].parse(payload));
    case "party.patch":
      return patchParty(ctx, id, validators[operation].parse(payload));
    case "party.opening":
      return createPartyOpeningEntry(ctx, id, validators[operation].parse(payload));
    case "party.archive":
      return setPartyArchived(ctx, id, validators[operation].parse(payload), true);
    case "party.restore":
      return setPartyArchived(ctx, id, validators[operation].parse(payload), false);
    case "party.bank":
      return setPartyBankDetails(ctx, id, validators[operation].parse(payload));
    case "party-category.create":
      return createPartyDefinition(ctx, "category", validators[operation].parse(payload));
    case "party-custom-field.create":
      return createPartyDefinition(ctx, "custom-field", validators[operation].parse(payload));
    case "party-category.rename":
      return renamePartyDefinition(ctx, "category", id, validators[operation].parse(payload));
    case "party-custom-field.rename":
      return renamePartyDefinition(ctx, "custom-field", id, validators[operation].parse(payload));
    case "party-category.archive":
      return setPartyDefinitionArchived(
        ctx,
        "category",
        id,
        validators[operation].parse(payload),
        true,
      );
    case "party-custom-field.archive":
      return setPartyDefinitionArchived(
        ctx,
        "custom-field",
        id,
        validators[operation].parse(payload),
        true,
      );
    case "item.create":
      return createItem(ctx, validators[operation].parse(payload));
    case "item.update":
      return updateItem(ctx, id, validators[operation].parse(payload));
    case "item.delete":
      return deleteItem(ctx, id, validators[operation].parse(payload));
    case "item.restore":
      return restoreItem(ctx, id, validators[operation].parse(payload));
    case "item-category.create":
      return createItemCategory(ctx, validators[operation].parse(payload));
    case "item-category.update":
      return updateItemCategory(ctx, id, validators[operation].parse(payload));
    case "item-settings.patch":
      return patchItemSettings(ctx, validators[operation].parse(payload));
    case "godown.create":
      return createGodown(ctx, validators[operation].parse(payload));
    case "godown.patch":
      return patchGodown(ctx, id, validators[operation].parse(payload));
    case "stock.opening":
      return recordStock(ctx, validators[operation].parse(payload), true);
    case "stock.adjust":
      return recordStock(ctx, validators[operation].parse(payload), false);
    case "stock.transfer":
      return transfer(ctx, validators[operation].parse(payload));
    case "batch.mutate":
      return mutateBatch(ctx, validators[operation].parse(payload));
    case "serial.opening":
      return postSerialOpening(ctx, validators[operation].parse(payload));
    case "item-pricing.patch":
      return patchItemPricing(ctx, id, validators[operation].parse(payload));
    case "item-pricing.put-party":
      return putItemPartyPrice(ctx, id, command.relatedId!, validators[operation].parse(payload));
    case "item-pricing.delete-party":
      return deleteItemPartyPrice(
        ctx,
        id,
        command.relatedId!,
        validators[operation].parse(payload),
      );
    case "business.patch":
      return patchBusinessProfile(ctx, validators[operation].parse(payload));
    case "staff.create": {
      // Same request as Add Staff, plus the India date the device added it offline.
      const { enrolledOn, ...request } = validators[operation].parse(payload);
      return createStaff(ctx, request, enrolledOn);
    }
    case "staff.update":
      return updateStaff(ctx, id, validators[operation].parse(payload));
    case "staff.attendance": {
      const { date, ...request } = validators[operation].parse(payload);
      return saveStaffAttendance(ctx, id, date, request);
    }
    case "staff.settings":
      return saveStaffSettings(ctx, validators[operation].parse(payload));
    case "quotation.create": {
      const request = validators[operation].parse(payload);
      if (request.id !== id) throw badRequest("resourceId must be the quotation ID");
      return createQuotation(ctx, request);
    }
    case "quotation.update":
      return updateQuotation(ctx, id, validators[operation].parse(payload));
    case "quotation.cancel":
      return cancelQuotation(ctx, id, validators[operation].parse(payload));
    case "quotation.convert":
      return convertQuotation(ctx, id, validators[operation].parse(payload));
    case "cash-bank.entry": {
      const request = validators[operation].parse(payload);
      if (request.id !== id) throw badRequest("resourceId must be the entry ID");
      return createCashBankEntry(ctx, request);
    }
  }
  throw badRequest("Unsupported command");
}
