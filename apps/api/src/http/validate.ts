import type { Request, RequestHandler } from "express";
import type { ZodSchema } from "zod";
import { uuidSchema } from "@pos/contracts";

import { badRequest } from "./errors.ts";

/** Validates and REPLACES the body, so handlers only ever see parsed data. */
export const validateBody =
  (schema: ZodSchema): RequestHandler =>
  (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };

export const validateQuery =
  (schema: ZodSchema): RequestHandler =>
  (req, _res, next) => {
    Object.defineProperty(req, "validatedQuery", {
      value: schema.parse(req.query),
      writable: false,
      configurable: true,
    });
    next();
  };

/**
 * Reads a UUID route parameter, rejecting anything malformed before it reaches
 * the database. Express types params as possibly absent, which is honest —
 * this narrows it in the one place that should decide what to do about it.
 */
export function uuidParam(req: Request, name = "id"): string {
  const parsed = uuidSchema.safeParse(req.params[name]);
  if (!parsed.success) throw badRequest(`Invalid ${name}`);
  return parsed.data;
}
