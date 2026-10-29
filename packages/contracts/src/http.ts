import { z } from "zod";

export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string().optional(), issues: z.array(z.unknown()).optional() }),
});
export const emptyQuerySchema = z.object({}).strict();
export type ApiErrorResponse = z.infer<typeof errorResponseSchema>;

export const healthResponseSchema = z.object({ ok: z.boolean() });
