import type { RequestHandler } from "express";

import type { Role } from "../db/schema/auth.ts";
import { AppError, unauthorized } from "./errors.ts";
import { verifyAccessToken } from "../modules/auth/tokens.ts";

/**
 * Establishes the tenant for the request from a VERIFIED token claim.
 *
 * businessId comes from the signed JWT and nowhere else — never a header, query
 * parameter or body field. A client that can name its own tenant makes Row-Level
 * Security decorative, because RLS faithfully enforces whatever tenant it is
 * given. This function is the only place that decides what that is.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) {
    next(unauthorized("Missing bearer token"));
    return;
  }

  const claims = await verifyAccessToken(header.slice("Bearer ".length).trim());
  if (!claims) {
    next(unauthorized("Invalid or expired token"));
    return;
  }

  req.ctx = {
    businessId: claims.biz,
    userId: claims.sub,
    role: claims.role,
    deviceId: claims.did,
  };
  next();
};

/**
 * Role check. Deliberately a short list rather than a permission matrix —
 * three roles do not need one, and a matrix nobody can hold in their head is
 * how authorisation bugs get written.
 */
export const requireRole =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.ctx) {
      next(unauthorized());
      return;
    }
    if (!allowed.includes(req.ctx.role)) {
      next(new AppError(403, "forbidden", `Requires role: ${allowed.join(" or ")}`));
      return;
    }
    next();
  };
