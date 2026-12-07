import { authMethodSchema } from "@pos/contracts";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  DATABASE_URL_UNPOOLED: z.string().url().optional(),
  DATABASE_PROVIDER: z.enum(["neon", "local"]).default("neon"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  AUTH_METHOD: authMethodSchema.default("password"),
  OFFLINE_GRANT_PRIVATE_KEY: z.string().default(''),
  OFFLINE_GRANT_PUBLIC_KEY: z.string().default(''),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  // Fail at boot with the full list, not one variable at a time on first use.
  console.error("Invalid environment:");
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
