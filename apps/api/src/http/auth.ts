import type { RequestHandler } from "express";

import { withSystem } from "../db/system.ts";
import { activeMembership } from "../db/queries/manage-users.ts";

import type { Role } from "@pos/contracts";
import { AppError, unauthorized } from "./errors.ts";
import { verifyAccessToken } from "../modules/auth/tokens.ts";

/**
 * Establishes the tenant for the request from a VERIFIED token claim.
 *
 * businessId comes from the signed JWT and nowhere else — never a header, query
 * parameter or body field. A client that can name its own tenant makes Row-Level
 * Security decorative, because RLS faithfully enforces whatever tenant it is
 * given. This function establishes normal tenant-request context. Account-level
 * invitation acceptance separately verifies a signed invitation capability.
 */
const authenticateSession = (businessRequired: boolean): RequestHandler => async (req, _res, next) => {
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

  // Signed tenant identity + live membership. Revoked sessions never regain
  // access when a membership is later re-added; tokens carry a membership epoch.
  const membership = claims.biz === null ? undefined : await withSystem(tx => activeMembership(tx, claims.biz!, claims.sub));
  const selected = claims.biz !== null && membership && (claims.mv ?? 1) === membership.sessionVersion;
  if (businessRequired && !selected) {
    next(new AppError(403, claims.biz === null ? "business_required" : "membership_revoked",
      claims.biz === null ? "Create or select a business first" : "Business access changed; sign in or select a business again"));
    return;
  }
  req.account = {
    businessId: selected ? claims.biz : null, userId: claims.sub,
    role: selected ? membership.role : null, deviceId: selected ? claims.did : null,
  };
  if (selected) req.ctx = { businessId: claims.biz!, userId: claims.sub, role: membership.role, deviceId: claims.did, membershipSessionVersion: claims.mv ?? 1 };
  next();
};

export const authenticateAccount = authenticateSession(false);
export const authenticate = authenticateSession(true);

/**
 * Coarse role guard. Detailed cross-module permissions are deferred.
 * authenticateSession resolves the current database role before this runs.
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
