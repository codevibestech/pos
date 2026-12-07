import type { Request } from "express";

import type { AccountContext, Role } from "@pos/contracts";
import { unauthorized } from "./errors.ts";

export interface RequestContext {
  /** From a verified token claim. Never from a header or body. */
  businessId: string;
  userId: string;
  role: Role;
  deviceId: string | null;
  /** Verified access-token epoch, used when issuing offline authorization. */
  membershipSessionVersion?: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx?: RequestContext;
      account?: AccountContext;
    }
  }
}

/** Throws rather than returning undefined — a route without a tenant is a bug. */
export function requireContext(req: Request): RequestContext {
  if (!req.ctx) throw unauthorized();
  return req.ctx;
}

export function requireAccount(req: Request): AccountContext {
  if (!req.account) throw unauthorized();
  return req.account;
}
