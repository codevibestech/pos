import type { businesses } from "../../db/schema/businesses.ts";
import type { BusinessProfile } from "@pos/contracts";

/** One representation for HTTP, mutation replays and business sync payloads. */
export function businessProfile(row: typeof businesses.$inferSelect): BusinessProfile {
  return {
    id: row.id, name: row.name, phone: row.phone, email: row.email,
    billingAddress: row.billingAddress, stateCode: row.stateCode, pincode: row.pincode,
    city: row.city, gstRegistered: row.gstRegistered, gstin: row.gstin, panNumber: row.panNumber,
    businessTypes: row.businessTypes, industryType: row.industryType,
    registrationType: row.registrationType, customFields: row.customFields,
    version: row.version, updatedAt: row.updatedAt.toISOString(), updatedByUserId: row.updatedByUserId,
  };
}
