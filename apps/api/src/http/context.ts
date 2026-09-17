import type { Request } from "express";
import { unauthorized } from "./errors.ts";

export interface RequestContext {
  businessId: string;
  userId: string;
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
