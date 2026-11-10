import { z } from 'zod';
import { createBusinessSchema } from './auth.ts';
import { optionalContactPhoneInputSchema, panNumberSchema } from './primitives.ts';
import { businessProfileSchema, patchBusinessSchema, profileChangesSchema, businessRegistrationIssue, type BusinessProfile } from './businesses.ts';
/** Browser/desktop form state only; existing HTTP schemas remain unchanged. */
export const businessSettingsDraftSchema = z.object({
  name: z.string(), phone: z.string(), email: z.string(), address: z.string(), state: z.string(),
  pincode: z.string(), city: z.string(), pan: z.string(), gstin: z.string(), gst: z.string(),
  industry: z.string(), registration: z.string(), tds: z.boolean(), tcs: z.boolean(),
});
export type BusinessSettingsDraft = z.infer<typeof businessSettingsDraftSchema>;
export const businessPreviewContactFormSchema = z.object({
  phone: optionalContactPhoneInputSchema,
  pan: z.string().trim().pipe(z.literal('').or(panNumberSchema)),
});
const fieldNames: Record<string, string> = { billingAddress: 'address', stateCode: 'state', panNumber: 'pan', gstRegistered: 'gst', businessTypes: 'types', industryType: 'industry', registrationType: 'registration', customFields: 'details' };
export function businessProfileForm(profile: BusinessProfile) {
  return {
    draft: { name: profile.name, phone: profile.phone ?? '', email: profile.email ?? '', address: profile.billingAddress ?? '', state: profile.stateCode === null ? '' : String(profile.stateCode), pincode: profile.pincode ?? '', city: profile.city ?? '', pan: profile.panNumber ?? '', gstin: profile.gstin ?? '', gst: profile.gstRegistered === null ? '' : profile.gstRegistered ? 'yes' : 'no', industry: profile.industryType ?? '', registration: profile.registrationType ?? '', tds: false, tcs: false },
    types: [...profile.businessTypes], details: profile.customFields.map(field => ({ ...field })),
  };
}
export const businessEditFormSchema = z.object({
  baseline: businessProfileSchema, draft: businessSettingsDraftSchema, types: z.array(z.string()),
  details: z.array(z.object({ id: z.string().uuid(), label: z.string(), value: z.string() })),
}).transform((form, ctx) => {
  const before = businessProfileForm(form.baseline);
  const blank = (value: string) => value.trim() || null;
  const candidate = { name: form.draft.name.trim(), phone: blank(form.draft.phone), email: blank(form.draft.email), billingAddress: blank(form.draft.address), stateCode: form.draft.state === '' ? null : Number(form.draft.state), pincode: blank(form.draft.pincode), city: blank(form.draft.city), panNumber: blank(form.draft.pan), gstin: form.draft.gst === 'no' ? null : blank(form.draft.gstin), gstRegistered: form.draft.gst === 'yes' ? true : form.draft.gst === 'no' ? false : null, businessTypes: form.types, industryType: blank(form.draft.industry), registrationType: blank(form.draft.registration), customFields: form.details };
  const original = { ...form.baseline };
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(candidate)) {
    // Do not normalize or rewrite an untouched legacy field.
    const uiKey = fieldNames[key] ?? key;
    const unchanged = uiKey === 'types' ? JSON.stringify(form.types) === JSON.stringify(before.types) : uiKey === 'details' ? JSON.stringify(form.details) === JSON.stringify(before.details) : form.draft[uiKey as keyof BusinessSettingsDraft] === before.draft[uiKey as keyof BusinessSettingsDraft];
    if (!unchanged && JSON.stringify(value) !== JSON.stringify(original[key as keyof BusinessProfile]))
      changes[key] = value;
  }
  if (form.draft.gst !== 'yes' && form.draft.gst !== 'no')
    ctx.addIssue({ code: 'custom', path: ['gst'], message: 'Choose Yes or No for GST registration.' });
  // Explicit No must clear a previously retained GSTIN atomically.
  if (form.draft.gst === 'no' && form.baseline.gstin !== null)
    changes.gstin = null;
  const registration = businessRegistrationIssue({ ...form.baseline, ...candidate });
  if (registration)
    ctx.addIssue({ code: 'custom', path: ['gstin'], message: registration });
  if (!Object.keys(changes).length)
    return {} as z.infer<typeof profileChangesSchema>;
  const result = profileChangesSchema.safeParse(changes);
  if (!result.success) {
    for (const issue of result.error.issues)
      ctx.addIssue({ ...issue, path: [fieldNames[String(issue.path[0])] ?? String(issue.path[0]), ...issue.path.slice(1)] });
    return z.NEVER;
  }
  return result.data;
});
export const businessCreationDraftSchema = z.object({
  id: createBusinessSchema.shape.id, mutationId: patchBusinessSchema.shape.mutationId,
  name: createBusinessSchema.shape.name.trim().min(1), businessType: z.string(), industry: z.string(), registration: z.string().min(1, 'Select an incorporation type.'),
}).superRefine((draft, ctx) => {
  const result = profileChangesSchema.safeParse(classificationValues(draft));
  if (!result.success)
    for (const issue of result.error.issues)
      ctx.addIssue({ ...issue, path: [({ businessTypes: 'businessType', industryType: 'industry', registrationType: 'registration' } as Record<string, string>)[String(issue.path[0])] ?? String(issue.path[0])] });
});
export type BusinessCreationDraft = z.infer<typeof businessCreationDraftSchema>;
function classificationValues(draft: {
  businessType: string;
  industry: string;
  registration: string;
}) {
  return { businessTypes: draft.businessType ? [draft.businessType] : [], industryType: draft.industry || null, registrationType: draft.registration || null };
}
export const businessCreationCheckpointSchema = z.object({
  userId: z.string().uuid(), originalBusinessId: z.string().uuid().nullable(), input: businessCreationDraftSchema,
  created: z.boolean(), complete: z.boolean(), patch: patchBusinessSchema.optional(),
});
export type BusinessCreationCheckpoint = z.infer<typeof businessCreationCheckpointSchema>;
export function businessCreationChanges(draft: {
  businessType: string;
  industry: string;
  registration: string;
}) { return profileChangesSchema.parse(classificationValues(draft)); }
