import { Router } from "express";

import { authenticate } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody } from "../../http/validate.ts";
import {
  createBusinessSchema,
  refreshSchema,
  requestOtpSchema,
  switchBusinessSchema,
  verifyOtpSchema,
} from "./auth.schema.ts";
import * as service from "./auth.service.ts";

/** Unauthenticated. Mounted before the authenticate middleware. */
export const authRouter: Router = Router();

authRouter.post("/otp/request", validateBody(requestOtpSchema), async (req, res) => {
  await service.requestOtp(req.body.phone);
  // Always 202, whether or not the phone is known — otherwise this endpoint
  // becomes a way to enumerate which numbers are registered.
  res.status(202).json({ sent: true });
});

authRouter.post("/otp/verify", validateBody(verifyOtpSchema), async (req, res) => {
  res.json(await service.verifyOtp(req.body));
});

authRouter.post("/refresh", validateBody(refreshSchema), async (req, res) => {
  res.json(await service.refresh(req.body.refreshToken));
});

authRouter.post("/switch-business", validateBody(switchBusinessSchema), async (req, res) => {
  res.json(await service.refresh(req.body.refreshToken, req.body.businessId));
});

authRouter.post("/logout", validateBody(refreshSchema), async (req, res) => {
  await service.logout(req.body.refreshToken);
  res.status(204).end();
});

/**
 * Requires a token but not a business — a new user has one and no shop yet.
 * This is the bootstrap that gives them a tenant to work in.
 */
export const accountRouter: Router = Router();

accountRouter.post("/businesses", authenticate, validateBody(createBusinessSchema), async (req, res) => {
  const business = await service.createBusiness(requireContext(req).userId, req.body);
  res.status(201).json({ business });
});

accountRouter.get("/me", authenticate, (req, res) => {
  const ctx = requireContext(req);
  res.json({ userId: ctx.userId, businessId: ctx.businessId, role: ctx.role, deviceId: ctx.deviceId });
});
