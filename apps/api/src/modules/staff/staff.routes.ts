import {
  apiRoutes,
  createStaffSchema,
  emptyQuerySchema,
  putStaffAttendanceSchema,
  putStaffSettingsSchema,
  staffAttendanceParamsSchema,
  staffAttendanceQuerySchema,
  staffDailyQuerySchema,
  staffIdParamsSchema,
  staffListQuerySchema,
  updateStaffSchema,
} from "@pos/contracts";
import { Router } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import {
  createStaff,
  getDailyAttendance,
  getStaff,
  getStaffAttendance,
  getStaffSettings,
  listStaff,
  saveStaffAttendance,
  saveStaffSettings,
  updateStaff,
} from "./staff.service.ts";

const paths = apiRoutes.staff;
export const staffRouter: Router = Router();
staffRouter.use(
  (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  },
  authenticate,
  requireRole("owner"),
);

staffRouter.get(paths.collection, async (req, res) => {
  res.json(await listStaff(requireContext(req), staffListQuerySchema.parse(req.query)));
});
staffRouter.post(
  paths.collection,
  validateQuery(emptyQuerySchema),
  validateBody(createStaffSchema),
  async (req, res) => {
    res.status(201).json(await createStaff(requireContext(req), req.body));
  },
);
staffRouter.get(paths.settings, validateQuery(emptyQuerySchema), async (req, res) => {
  res.json(await getStaffSettings(requireContext(req)));
});
staffRouter.put(
  paths.settings,
  validateQuery(emptyQuerySchema),
  validateBody(putStaffSettingsSchema),
  async (req, res) => {
    res.json(await saveStaffSettings(requireContext(req), req.body));
  },
);
staffRouter.get(paths.daily, async (req, res) => {
  res.json(await getDailyAttendance(requireContext(req), staffDailyQuerySchema.parse(req.query)));
});
staffRouter.get(paths.member, validateQuery(emptyQuerySchema), async (req, res) => {
  const { staffId } = staffIdParamsSchema.parse(req.params);
  res.json(await getStaff(requireContext(req), staffId));
});
staffRouter.patch(
  paths.member,
  validateQuery(emptyQuerySchema),
  validateBody(updateStaffSchema),
  async (req, res) => {
    const { staffId } = staffIdParamsSchema.parse(req.params);
    res.json(await updateStaff(requireContext(req), staffId, req.body));
  },
);
staffRouter.get(paths.attendance, async (req, res) => {
  const { staffId } = staffIdParamsSchema.parse(req.params);
  const { month } = staffAttendanceQuerySchema.parse(req.query);
  res.json(await getStaffAttendance(requireContext(req), staffId, month));
});
staffRouter.put(
  paths.day,
  validateQuery(emptyQuerySchema),
  validateBody(putStaffAttendanceSchema),
  async (req, res) => {
    const { staffId, date } = staffAttendanceParamsSchema.parse(req.params);
    res.json(await saveStaffAttendance(requireContext(req), staffId, date, req.body));
  },
);
