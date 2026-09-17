import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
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
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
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

  // Never leak an internal message or stack to a client.
  console.error("unhandled error:", err);
  res.status(500).json({ error: { code: "internal_error", message: "Something went wrong" } });
};
