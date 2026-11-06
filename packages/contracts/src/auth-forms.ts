import { z } from 'zod';
import { loginSchema, registerSchema } from './auth.ts';
import { phoneSchema, otpCodeSchema } from './primitives.ts';

/** Form-only state; API input schemas remain unchanged. */
export const authFormDraftSchema = z.object({
  method: z.enum(['password', 'otp']), register: z.boolean(), phone: z.string(),
  password: z.string(), confirmPassword: z.string(), code: z.string(), codeRequested: z.boolean(),
}).superRefine((value, ctx) => {
  if (value.method === 'password') {
    const result = (value.register ? registerSchema : loginSchema).safeParse(value);
    if (!result.success) for (const issue of result.error.issues) ctx.addIssue(issue);
    if (value.register && value.password !== value.confirmPassword) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
  } else {
    const phone = phoneSchema.safeParse(value.phone);
    if (!phone.success) for (const issue of phone.error.issues) ctx.addIssue({ ...issue, path: ['phone'] });
    if (value.codeRequested && !otpCodeSchema.safeParse(value.code).success) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: 'Enter the six-digit code.' });
  }
});
export type AuthFormDraft = z.infer<typeof authFormDraftSchema>;
