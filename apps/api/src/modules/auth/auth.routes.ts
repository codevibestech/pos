import {
  emptyQuerySchema,
  patchAccountProfileSchema,
  apiRoutes,
  createBusinessSchema,
  refreshSchema,
  requestOtpSchema,
  switchBusinessSchema,
  verifyOtpSchema,
  loginSchema,
  registerSchema,
  offlineGrantRequestSchema,
} from "@pos/contracts";
import { Router } from "express";

import { authenticateAccount, authenticate } from "../../http/auth.ts";
import { requireAccount, requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import * as service from "./auth.service.ts";
import * as profileService from "./account-profile.service.ts";
import { issueOfflineGrant } from './offline-grant.service.ts';

/** Unauthenticated. Mounted before the authenticate middleware. */
export const authRouter: Router = Router();

authRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
authRouter.post(apiRoutes.auth.offlineGrant, authenticate, validateQuery(emptyQuerySchema), validateBody(offlineGrantRequestSchema), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await issueOfflineGrant(requireContext(req), req.body));
});

authRouter.get(apiRoutes.auth.config, (_req, res) => {
  res.json(service.authConfig());
});
authRouter.post(
  apiRoutes.auth.registrationOtp,
  validateBody(requestOtpSchema),
  async (req, res) => {
    await service.requestRegistrationOtp(req.body.phone);
    res.status(202).json({ sent: true });
  },
);
authRouter.post(apiRoutes.auth.register, validateBody(registerSchema), async (req, res) => {
  res.status(201).json(await service.register(req.body));
});
authRouter.post(apiRoutes.auth.login, validateBody(loginSchema), async (req, res) => {
  res.json(await service.login(req.body));
});

authRouter.post(apiRoutes.auth.otpRequest, validateBody(requestOtpSchema), async (req, res) => {
  await service.requestOtp(req.body.phone);
  // Always 202, whether or not the phone is known — otherwise this endpoint
  // becomes a way to enumerate which numbers are registered.
  res.status(202).json({ sent: true });
});

authRouter.post(apiRoutes.auth.otpVerify, validateBody(verifyOtpSchema), async (req, res) => {
  res.json(await service.verifyOtp(req.body));
});

authRouter.post(apiRoutes.auth.refresh, validateBody(refreshSchema), async (req, res) => {
  res.json(await service.refresh(req.body.refreshToken));
});

authRouter.post(
  apiRoutes.auth.switchBusiness,
  validateBody(switchBusinessSchema),
  async (req, res) => {
    res.json(await service.refresh(req.body.refreshToken, req.body.businessId, req.body));
  },
);

authRouter.post(apiRoutes.auth.logout, validateBody(refreshSchema), async (req, res) => {
  await service.logout(req.body.refreshToken);
  res.status(204).end();
});

/**
 * Accepts a verified account token before a business exists.
 * This is the bootstrap that gives them a tenant to work in.
 */
export const accountRouter: Router = Router();
accountRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

accountRouter.post(
  apiRoutes.account.businesses,
  authenticateAccount,
  validateBody(createBusinessSchema),
  async (req, res) => {
    const business = await service.createBusiness(requireAccount(req).userId, req.body);
    res.status(201).json({ business });
  },
);

accountRouter.get(apiRoutes.account.me, authenticateAccount, (req, res) => {
  const ctx = requireAccount(req);
  res.json({
    userId: ctx.userId,
    businessId: ctx.businessId,
    role: ctx.role,
    deviceId: ctx.deviceId,
  });
});

accountRouter.get(
  apiRoutes.account.profile,
  authenticateAccount,
  validateQuery(emptyQuerySchema),
  async (req, res) => {
    res.json(await profileService.getAccountProfile(requireAccount(req).userId));
  },
);
accountRouter.patch(
  apiRoutes.account.profile,
  authenticateAccount,
  validateQuery(emptyQuerySchema),
  validateBody(patchAccountProfileSchema),
  async (req, res) => {
    res.json(await profileService.patchAccountProfile(requireAccount(req).userId, req.body));
  },
);
