import { z } from "zod";
import { calendarDaySchema } from "./payment-preview.ts";

// Draft validation and presentation catalogs only; not expense posting contracts.
export const EXPENSE_PAYMENT_MODES = [
  "Cash",
  "UPI",
  "Card",
  "Netbanking",
  "Bank Transfer",
  "Cheque",
] as const;
export const EXPENSE_PREVIEW_CATEGORIES = [
  "Bank Fee and Charges",
  "Employee Salaries & Advances",
  "Printing and Stationery",
  "Raw Material",
  "Rent Expense",
  "Repair & Maintenance",
  "Telephone & Internet Expense",
  "Transportation & Travel Expense",
] as const;
export { ITEM_GST_RATE_PRESETS_BP as EXPENSE_PREVIEW_TAX_RATES } from "./items.ts";
const money = z
  .string()
  .trim()
  .regex(/^\d{1,9}(?:\.\d{1,2})?$/, "Enter up to 9 digits and 2 decimal places.");
const nonzero = (value: string) => /[1-9]/.test(value);
const text = z.string().trim().max(200);
export const expenseCategoryPreviewSchema = z.object({
  name: text.min(1, "Enter a category name."),
});
export type ExpenseCategoryPreview = z.infer<typeof expenseCategoryPreviewSchema>;
export const expenseItemPreviewSchema = z.object({
  id: z.string().uuid(),
  name: text.min(1, "Enter an item name."),
  type: z.enum(["Product", "Service"]),
  price: money,
  inclusive: z.boolean(),
  unit: text.min(1, "Select a unit."),
  hsn: z
    .string()
    .trim()
    .max(8)
    .refine((value) => value === "" || /^\d{4,8}$/.test(value), "Use 4–8 digits for HSN/SAC."),
  gstRateBp: z.number().int().min(0).max(10000),
  itc: z.enum(["Eligible", "Ineligible"]),
});
export type ExpenseItemPreview = z.infer<typeof expenseItemPreviewSchema>;
export const expenseLinePreviewSchema = expenseItemPreviewSchema.extend({
  lineId: z.string().uuid(),
  qty: z
    .string()
    .trim()
    .regex(/^\d{1,6}(?:\.\d{1,3})?$/, "Use a quantity with up to 3 decimal places.")
    .refine(nonzero, "Quantity must be greater than zero."),
});
export type ExpenseLinePreview = z.infer<typeof expenseLinePreviewSchema>;
export const expenseSettingsPreviewSchema = z.object({
  prefix: text.max(40),
  sequence: z.string().regex(/^[1-9]\d{0,8}$/, "Enter a positive sequence with up to 9 digits."),
  showImages: z.boolean(),
  customNumbering: z.boolean().optional(),
});
export type ExpenseSettingsPreview = z.infer<typeof expenseSettingsPreviewSchema>;
export const expenseDraftPreviewSchema = z
  .object({
    withGst: z.boolean(),
    party: text,
    partyId: z.string().uuid().nullable().optional(),
    bankAccountId: z.string().uuid().nullable().optional(),
    bankAccountName: text.optional(),
    categoryId: z.string().min(1, "Select an expense category."),
    prefix: text.max(40),
    sequence: z.string().regex(/^[1-9]\d{0,8}$/, "Enter a positive sequence with up to 9 digits."),
    originalNumber: text,
    date: calendarDaySchema,
    paymentMode: z.union([z.literal(""), z.enum(EXPENSE_PAYMENT_MODES)]),
    note: z.string().trim().max(2000),
    amount: money,
    lines: z.array(expenseLinePreviewSchema).max(100),
    charges: z
      .array(
        z.object({
          id: z.string().uuid(),
          name: text.min(1, "Enter a charge name."),
          amount: money,
          gstRateBp: z.number().int().min(0).max(10000),
        }),
      )
      .max(20),
    discountType: z.enum(["amount", "percentage"]),
    discount: money,
  })
  .superRefine((value, ctx) => {
    if (value.withGst && !value.lines.length)
      ctx.addIssue({
        code: "custom",
        path: ["lines"],
        message: "Add at least one item for a GST expense.",
      });
    if (!value.lines.length && !nonzero(value.amount))
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: "Enter an expense amount greater than zero.",
      });
    if (value.discountType === "percentage" && Number(value.discount) > 100)
      ctx.addIssue({ code: "custom", path: ["discount"], message: "Discount cannot exceed 100%." });
  });
export type ExpenseDraftPreview = z.infer<typeof expenseDraftPreviewSchema>;
