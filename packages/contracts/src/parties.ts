import { z } from "zod";
import { ifscSchema, upiIdSchema } from "./bank-accounts.ts";
import { MAX_PROFILE_VERSION } from "./businesses.ts";
import { partyCategoryNameSchema, partyGstinSchema, MAX_PARTY_SHIPPING_ADDRESSES, MAX_PARTY_CUSTOM_FIELDS } from "./party-preview.ts";
import { calendarDaySchema, previewBankAccountNumberSchema } from "./payment-preview.ts";
import { contactPhoneSchema, panNumberSchema, pincodeSchema, stateCodeSchema, uuidSchema } from "./primitives.ts";

const id = uuidSchema.toLowerCase();
const timestamp = z.string().datetime({ offset: true });
const calendarDay = calendarDaySchema.refine(value => !value.startsWith("0000"), "Use a positive calendar year");
// Postgres text and JSONB cannot store NUL or unpaired UTF-16 surrogates.
const storableText = /^[^\u0000\uD800-\uDFFF]*$/u;
const text = z.string().trim().min(1).max(200).regex(storableText, "Use valid text");
const definitionName = partyCategoryNameSchema.regex(storableText, "Use valid text");
const street = z.string().trim().min(1).max(2000).regex(storableText, "Use valid text");
const queryInteger = z.union([z.number(), z.string().regex(/^\d+$/)]).pipe(z.coerce.number().int());
const page = queryInteger.pipe(z.number().min(1).max(10000)).default(1);
const perPage = queryInteger.pipe(z.number().min(1).max(100)).default(25);
const includeArchived = z.enum(["true", "false"]).optional();
export const partyTypeSchema = z.enum(["customer", "supplier"]);
export const partyDefinitionKindSchema = z.enum(["category", "custom-field"]);

export const partyShippingAddressSchema = z.object({
  id, name: text, address: street, stateCode: stateCodeSchema.nullable(),
  city: text.nullable(), pincode: pincodeSchema.nullable(),
}).strict();

export type PartyShippingAddress = z.infer<typeof partyShippingAddressSchema>;

export const partyShippingSchema = z.object({
  addresses: z.array(partyShippingAddressSchema).max(MAX_PARTY_SHIPPING_ADDRESSES),
  defaultAddressId: id.nullable(),
}).strict().superRefine(({ addresses, defaultAddressId }, ctx) => {
  const ids = new Set(addresses.map(address => address.id));
  if (ids.size !== addresses.length) ctx.addIssue({ code: "custom", path: ["addresses"], message: "Shipping address IDs must be unique" });
  if (addresses.length === 0 ? defaultAddressId !== null : !defaultAddressId || !ids.has(defaultAddressId)) {
    ctx.addIssue({ code: "custom", path: ["defaultAddressId"], message: "Choose one of the saved shipping addresses as default" });
  }
});

const customValuesSchema = z.array(z.object({ fieldId: id, value: street }).strict())
  .max(MAX_PARTY_CUSTOM_FIELDS)
  .refine(values => new Set(values.map(value => value.fieldId)).size === values.length, "Custom field IDs must be unique");

const partyValues = z.object({
  name: text,
  type: partyTypeSchema.default("customer"),
  categoryId: id.nullable().default(null),
  phone: contactPhoneSchema.nullable().default(null),
  email: z.string().trim().max(254).email().nullable().default(null),
  gstin: partyGstinSchema.nullable().default(null),
  pan: panNumberSchema.nullable().default(null),
  address: street.nullable().default(null),
  stateCode: stateCodeSchema.nullable().default(null),
  city: text.nullable().default(null),
  pincode: pincodeSchema.nullable().default(null),
  contactName: text.nullable().default(null),
  dateOfBirth: calendarDay.nullable().default(null),
  creditPeriodDays: z.number().int().min(0).max(9999).default(30),
  creditLimitPaise: z.number().int().nonnegative().safe().nullable().default(null),
  shipping: partyShippingSchema.default({ addresses: [], defaultAddressId: null }),
  customValues: customValuesSchema.default([]),
}).strict();

const openingInput = z.object({
  id, amountPaise: z.number().int().safe().refine(value => value !== 0, "Omit the opening entry when the balance is zero"),
  asOfDate: calendarDay,
}).strict();
export const partyOpeningEntrySchema = openingInput.extend({
  partyId: uuidSchema, businessId: uuidSchema, createdAt: timestamp, createdByUserId: uuidSchema,
}).strict();

export const partyMutationSchema = z.object({
  mutationId: id, baseVersion: z.number().int().positive().max(MAX_PROFILE_VERSION - 1),
}).strict();
export const createPartyOpeningEntrySchema = partyMutationSchema.extend({
  openingEntry: openingInput,
}).strict();
export const createPartySchema = partyValues.extend({
  id, mutationId: id, openingEntry: openingInput.optional(),
}).strict();
export const patchPartySchema = partyMutationSchema.extend({
  changes: partyValues.partial().strict()
    .refine(value => Object.values(value).some(field => field !== undefined), "Supply at least one party field"),
}).strict();

const resource = z.object({
  id: uuidSchema, businessId: uuidSchema, version: z.number().int().positive().max(MAX_PROFILE_VERSION),
  createdAt: timestamp, updatedAt: timestamp, archivedAt: timestamp.nullable(),
});
// Legacy contact columns predate validation. Read their stored values without rewriting them.
export const partySchema = partyValues.extend({
  ...resource.shape,
  name: z.string(), phone: z.string().nullable(), gstin: z.string().nullable(),
  address: z.string().nullable(), stateCode: z.number().int().nullable(),
  openingEntry: partyOpeningEntrySchema.nullable(),
}).strict();
export const partyListEntrySchema = partySchema.pick({
  id: true, businessId: true, name: true, type: true, categoryId: true,
  phone: true, version: true, createdAt: true, updatedAt: true, archivedAt: true,
}).extend({ balancePaise: z.number().int().safe().optional() });
export const partiesQuerySchema = z.object({
  page, perPage, includeArchived, search: text.optional(),
  includeBalance: z.enum(["true", "false"]).optional(),
  type: partyTypeSchema.optional(), categoryId: id.optional(),
  sortBy: z.enum(["name", "createdAt"]).default("name"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}).strict();
export const partyResponseSchema = z.object({ party: partySchema }).strict();
export const partiesResponseSchema = z.object({
  parties: z.array(partyListEntrySchema), totalCount: z.number().int().nonnegative(),
  page: z.number().int().positive(), perPage: z.number().int().positive(),
}).strict();

export const createPartyDefinitionSchema = z.object({ id, mutationId: id, name: definitionName }).strict();
export const renamePartyDefinitionSchema = partyMutationSchema.extend({ name: definitionName }).strict();
export const partyDefinitionSchema = resource.extend({ name: definitionName, kind: partyDefinitionKindSchema }).strict();
export const partyDefinitionResponseSchema = z.object({ definition: partyDefinitionSchema }).strict();
export const partyDefinitionsQuerySchema = z.object({ page, perPage, includeArchived }).strict();
export const partyDefinitionsResponseSchema = z.object({
  definitions: z.array(partyDefinitionSchema.extend({ partyCount: z.number().int().nonnegative().nullable() })),
  totalCount: z.number().int().nonnegative(), page: z.number().int().positive(), perPage: z.number().int().positive(),
}).strict();

// Contact-owned bank metadata is separate from the business's payment accounts.
export const partyBankDetailsSchema = z.object({
  accountNumber: previewBankAccountNumberSchema,
  accountHolderName: text.nullable().default(null),
  ifsc: ifscSchema.nullable().default(null),
  bankName: text.nullable().default(null),
  branchName: text.nullable().default(null),
  upiId: upiIdSchema.nullable().default(null),
}).strict();
export const setPartyBankDetailsSchema = partyMutationSchema.extend({
  details: partyBankDetailsSchema.extend({ confirmAccountNumber: previewBankAccountNumberSchema }).strict()
    .refine(value => value.accountNumber === value.confirmAccountNumber, {
      path: ["confirmAccountNumber"], message: "Account numbers must match",
    }).nullable(),
}).strict();
export const partyBankDetailsResponseSchema = z.object({
  partyId: uuidSchema, version: z.number().int().positive(), details: partyBankDetailsSchema.nullable(),
}).strict();
export const partyBankMutationResponseSchema = partyBankDetailsResponseSchema.omit({ details: true }).extend({
  hasBankDetails: z.boolean(),
}).strict();
export const partyIdParamsSchema = z.object({ id: uuidSchema }).strict();

export type PartyProfile = z.infer<typeof partySchema>;
export type PartyDefinition = z.infer<typeof partyDefinitionSchema>;
export type PartyDefinitionKind = z.infer<typeof partyDefinitionKindSchema>;
export type PartyBankDetails = z.infer<typeof partyBankDetailsSchema>;
export type PartiesQuery = z.input<typeof partiesQuerySchema>;
export type ResolvedPartiesQuery = z.output<typeof partiesQuerySchema>;
export type PartyDefinitionsQuery = z.input<typeof partyDefinitionsQuerySchema>;
export type CreatePartyInput = z.input<typeof createPartySchema>;
export type CreatePartyOpeningEntryInput = z.input<typeof createPartyOpeningEntrySchema>;
export type PatchPartyInput = z.input<typeof patchPartySchema>;
export type PartyMutationInput = z.input<typeof partyMutationSchema>;
export type CreatePartyDefinitionInput = z.input<typeof createPartyDefinitionSchema>;
export type RenamePartyDefinitionInput = z.input<typeof renamePartyDefinitionSchema>;
export type SetPartyBankDetailsInput = z.input<typeof setPartyBankDetailsSchema>;

export type PartiesResponse = z.infer<typeof partiesResponseSchema>;
