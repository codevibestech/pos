import {
  acceptUserInvitationSchema, apiRoutes, createUserInvitationSchema, emptyQuerySchema,
  invitationsQuerySchema, memberMutationSchema, membersQuerySchema, patchMemberSchema,
  userActivitiesQuerySchema, userActivityFiltersSchema,
} from "@pos/contracts";
import { Router } from "express";
import { authenticate, authenticateAccount, requireRole } from "../../http/auth.ts";
import { requireAccount, requireContext } from "../../http/context.ts";
import { uuidParam, validateBody, validateQuery } from "../../http/validate.ts";
import * as service from "./manage-users.service.ts";

export const manageUsersRouter: Router = Router();
manageUsersRouter.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
manageUsersRouter.use(authenticate);
manageUsersRouter.get(apiRoutes.manageUsers.self, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.currentMember(requireContext(req)));
});
manageUsersRouter.use(requireRole("owner"));
manageUsersRouter.get(apiRoutes.manageUsers.users, validateQuery(membersQuerySchema), async (req, res) => {
  res.json(await service.listMembers(requireContext(req), req.query));
});
manageUsersRouter.get(apiRoutes.manageUsers.member, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.getMember(requireContext(req), uuidParam(req)));
});
manageUsersRouter.get(apiRoutes.manageUsers.roles, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.userRoles(requireContext(req)));
});
manageUsersRouter.get(apiRoutes.manageUsers.summary, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await service.userSummary(requireContext(req)));
});
manageUsersRouter.get(apiRoutes.manageUsers.invitations, validateQuery(invitationsQuerySchema), async (req, res) => {
  res.json(await service.listInvitations(requireContext(req), req.query));
});
manageUsersRouter.post(apiRoutes.manageUsers.invitations, validateQuery(emptyQuerySchema), validateBody(createUserInvitationSchema), async (req, res) => {
  res.status(201).json(await service.createInvitation(requireContext(req), req.body));
});
manageUsersRouter.post(apiRoutes.manageUsers.resend, validateQuery(emptyQuerySchema), validateBody(memberMutationSchema), async (req, res) => {
  res.json(await service.changeInvitation(requireContext(req), uuidParam(req), req.body, true));
});
manageUsersRouter.post(apiRoutes.manageUsers.cancel, validateQuery(emptyQuerySchema), validateBody(memberMutationSchema), async (req, res) => {
  res.json(await service.changeInvitation(requireContext(req), uuidParam(req), req.body, false));
});
manageUsersRouter.patch(apiRoutes.manageUsers.member, validateQuery(emptyQuerySchema), validateBody(patchMemberSchema), async (req, res) => {
  res.json(await service.patchMember(requireContext(req), uuidParam(req), req.body));
});
manageUsersRouter.post(apiRoutes.manageUsers.revoke, validateQuery(emptyQuerySchema), validateBody(memberMutationSchema), async (req, res) => {
  res.json(await service.revokeMember(requireContext(req), uuidParam(req), req.body));
});
manageUsersRouter.get(apiRoutes.manageUsers.activities, validateQuery(userActivitiesQuerySchema), async (req, res) => {
  res.json(await service.listActivities(requireContext(req), req.query));
});
manageUsersRouter.get(apiRoutes.manageUsers.activityStats, validateQuery(userActivityFiltersSchema), async (req, res) => {
  res.json(await service.activityStats(requireContext(req), req.query));
});
export const accountInvitationsRouter: Router = Router();
accountInvitationsRouter.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
accountInvitationsRouter.post(apiRoutes.accountInvitations.accept, authenticateAccount, validateQuery(emptyQuerySchema), validateBody(acceptUserInvitationSchema), async (req, res) => {
  res.json(await service.acceptInvitation(requireAccount(req), uuidParam(req), req.body));
});
