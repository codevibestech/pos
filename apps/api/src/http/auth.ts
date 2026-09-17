import type { RequestHandler } from "express";
import { unauthorized } from "./errors.ts";

/**
 * STUB. Replace with real JWT verification before this is reachable from
 * anywhere but localhost.
 *
 * Whatever replaces it must set req.ctx.businessId from a VERIFIED token claim.
 * Never from a header, query parameter or request body — businessId is the
 * tenant key, and trusting the client with it makes RLS decorative.
 */
export const authenticate: RequestHandler = (req, _res, next) => {
  const businessId = req.header("x-business-id");
  const userId = req.header("x-user-id");

  if (!businessId || !userId) {
    next(unauthorized("Missing x-business-id / x-user-id (auth stub)"));
    return;
  }

  req.ctx = {
    businessId,
    userId,
    deviceId: req.header("x-device-id") ?? null,
  };
  next();
};
