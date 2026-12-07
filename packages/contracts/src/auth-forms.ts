import { z } from "zod";
import { createBusinessSchema, loginSchema, registrationCredentialsSchema } from "./auth.ts";
import { loginPhoneInputSchema, otpCodeSchema } from "./primitives.ts";

/** Form-only state, validated against the shared rules for the current step. */
export const authFormDraftSchema = z
  .object({
    method: z.enum(["password", "otp"]),
    register: z.boolean(),
    phone: loginPhoneInputSchema,
    password: z.string(),
    confirmPassword: z.string(),
    businessName: z.string().trim(),
    code: z.string(),
    codeRequested: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.method === "password") {
      const result = (value.register ? registrationCredentialsSchema : loginSchema).safeParse(
        value,
      );
      if (!result.success)
        for (const issue of result.error.issues) if (issue.path[0] !== "phone") ctx.addIssue(issue);
      if (value.register) {
        if (value.password !== value.confirmPassword)
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["confirmPassword"],
            message: "Passwords do not match.",
          });
        const name = createBusinessSchema.shape.name.safeParse(value.businessName);
        if (!name.success)
          for (const issue of name.error.issues) ctx.addIssue({ ...issue, path: ["businessName"] });
      }
    }
    if (value.codeRequested && !otpCodeSchema.safeParse(value.code).success)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["code"],
        message: "Enter the six-digit code.",
      });
  });
export type AuthFormDraft = z.infer<typeof authFormDraftSchema>;

/** Keep post-auth redirects within the workspace after URL normalization. */
export function authReturnDestination(input: unknown): string {
  if (typeof input !== "string" || !input.startsWith("/app/")) return "/app/dashboard";
  try {
    const url = new URL(input, "https://workspace.invalid");
    return url.origin === "https://workspace.invalid" && url.pathname.startsWith("/app/")
      ? url.pathname + url.search + url.hash
      : "/app/dashboard";
  } catch {
    return "/app/dashboard";
  }
}
