import type { Request } from "express";

import type { Role } from "../db/schema/auth.ts";
import { unauthorized } from "./errors.ts";

export interface RequestContext {
  /** From a verified token claim. Never from a header or body. */
  businessId: string;
  userId: string;
  role: Role;
  deviceId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx?: RequestContext;
    }
  }
}

/** Throws rather than returning undefined — a route without a tenant is a bug. */
export function requireContext(req: Request): RequestContext {
  if (!req.ctx) throw unauthorized();
  return req.ctx;
}
