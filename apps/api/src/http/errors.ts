import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { isDatabaseConnectionError } from "../db/connection-errors.ts";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  // Written out longhand rather than as constructor parameter properties.
  // Node runs this file's TypeScript directly by stripping types, and
  // parameter properties emit code rather than erase — `pnpm dev` dies on
  // them with ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX. Same reason there are no
  // enums or namespaces in this codebase.
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (m: string) => new AppError(400, "bad_request", m);
export const unauthorized = (m = "Not authenticated") => new AppError(401, "unauthorized", m);
export const notFound = (m = "Not found") => new AppError(404, "not_found", m);
export const conflict = (m: string) => new AppError(409, "conflict", m);

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(notFound());

/**
 * Express 5 forwards rejected promises from async handlers here automatically,
 * so route code needs no try/catch.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: { code: "validation_failed", issues: err.issues },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }

  if (isDatabaseConnectionError(err)) {
    // A lost COMMIT acknowledgement may mean the write succeeded. Let the caller
    // replay its original mutation identity, rather than blindly resending here.
    console.error("Database connection unavailable during request.");
    res.status(503).json({
      error: {
        code: "database_unavailable",
        message:
          "Database connection interrupted. Retry the same operation with its original mutationId and payload; do not create a new operation.",
      },
    });
    return;
  }

  // Never leak an internal message or stack to a client.
  // Database errors can include SQL parameters. Storefront and order requests\n  // carry credentials or customer details, so log a fixed diagnostic here.\n  if (/^\/(storefronts|online-orders)(\/|$)/i.test(req.path))\n    console.error("Unhandled Online Orders request error.");\n  else console.error("unhandled error:", err);
  res.status(500).json({ error: { code: "internal_error", message: "Something went wrong" } });
};
