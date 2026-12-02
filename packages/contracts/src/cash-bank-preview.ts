import { z } from "zod";
import { calendarDaySchema } from "./payment-preview.ts";

/** Session UI drafts only, never financial posting commands. */
export const cashMovementPreviewSchema = z
  .object({
    sourceId: z.string().min(1, "Select an account."),
    destinationId: z.string(),
    kind: z.enum(["add", "reduce", "transfer"]),
    date: calendarDaySchema,
    amount: z
      .string()
      .trim()
      .regex(/^\d{1,9}(?:\.\d{1,2})?$/, "Enter up to 9 digits and 2 decimal places.")
      .refine((value) => /[1-9]/.test(value), "Amount must be greater than zero."),
    remarks: z.string().trim().max(1000, "Use at most 1000 characters."),
  })
  .superRefine((value, ctx) => {
    if (
      value.kind === "transfer" &&
      (!value.destinationId || value.destinationId === value.sourceId)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["destinationId"],
        message: "Select a different destination account.",
      });
    }
  });
export type CashMovementPreview = z.infer<typeof cashMovementPreviewSchema>;

export function cashMovementFormSchema(today: string, accountIds: readonly string[]) {
  return cashMovementPreviewSchema.superRefine((value, ctx) => {
    if (value.date > today)
      ctx.addIssue({ code: "custom", path: ["date"], message: "Choose today or an earlier date." });
    if (!accountIds.includes(value.sourceId))
      ctx.addIssue({ code: "custom", path: ["sourceId"], message: "Select an active account." });
    if (value.kind === "transfer" && !accountIds.includes(value.destinationId))
      ctx.addIssue({
        code: "custom",
        path: ["destinationId"],
        message: "Select an active account.",
      });
  });
}
