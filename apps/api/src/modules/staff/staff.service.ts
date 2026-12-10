import {
  defaultStaffSettings,
  staffAttendanceEntrySchema,
  staffAttendanceResponseSchema,
  staffListResponseSchema,
  staffDailyResponseSchema,
  staffMemberSchema,
  staffSettingsResponseSchema,
  type StaffOvertimeSnapshot,
  type createStaffSchema,
  type putStaffAttendanceSchema,
  type putStaffSettingsSchema,
  type staffListQuerySchema,
  type staffDailyQuerySchema,
  type updateStaffSchema,
} from "@pos/contracts";
import {
  resolveStaffOvertime,
  staffAttendanceDateProblem,
  staffEnrollmentProblem,
  staffUpdateProblem,
  type StaffRuleProblem,
} from "@pos/api-client";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import {
  activeMembership,
  lockManagedBusiness,
  requireCurrentMember,
} from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { payrollStaff, staffAttendance, staffAttendanceSettings } from "../../db/schema/staff.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";

const indiaDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const today = () => indiaDate.format(new Date());
const audit = (ctx: RequestContext, version: number) => ({
  version,
  updatedAt: new Date(),
  updatedByUserId: ctx.userId,
});
const staffKey = (ctx: RequestContext, id: string) =>
  and(eq(payrollStaff.businessId, ctx.businessId), eq(payrollStaff.id, id));

function read<T>(ctx: RequestContext, work: (tx: Tx) => Promise<T>) {
  return withTenant(
    ctx.businessId,
    async (tx) => {
      await lockManagedBusiness(tx, ctx.businessId, false);
      await requireCurrentMember(tx, ctx, true);
      return work(tx);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

function raise(problem: StaffRuleProblem): never {
  throw problem.kind === "conflict" ? conflict(problem.message) : badRequest(problem.message);
}

// The common feed carries invalidation only: salaries, phones and marks reach
// owner devices through the owner-only download, never through sync_log payloads.
const staffEvent = (row: { id: string; version: number }, op: "create" | "update") => ({
  entity: "staff",
  entityId: row.id,
  op,
  version: row.version,
  payload: { id: row.id, version: row.version },
});

function assertVersion(current: number, base: number) {
  if (current !== base)
    throw conflict(`Reload the record before editing. Current version is ${current}.`);
}

function staffView(row: typeof payrollStaff.$inferSelect) {
  const { id, name, staffType, phone, enrolledOn, inactiveOn, pay, version, managedUserId } = row;
  return staffMemberSchema.parse({
    id,
    name,
    staffType,
    phone,
    enrolledOn,
    inactiveOn,
    pay,
    version,
    source: managedUserId === null ? "manual" : pay === null ? "manage_users" : "linked",
    status: inactiveOn === null ? "active" : "inactive",
  });
}

async function findStaff(tx: Tx, ctx: RequestContext, staffId: string) {
  const [row] = await tx.select().from(payrollStaff).where(staffKey(ctx, staffId));
  if (!row) throw notFound("Staff member not found");
  return row;
}

async function ensurePhoneAvailable(tx: Tx, ctx: RequestContext, phone: string, staffId: string) {
  const [row] = await tx
    .select({ id: payrollStaff.id, managedUserId: payrollStaff.managedUserId })
    .from(payrollStaff)
    .where(and(eq(payrollStaff.businessId, ctx.businessId), eq(payrollStaff.phone, phone)));
  if (row && row.id !== staffId) {
    throw conflict(
      row.managedUserId
        ? "This staff member already comes from Manage Users. Open the existing staff profile."
        : "This mobile number already belongs to a staff member",
    );
  }
}

function staffFilter(ctx: RequestContext, query: z.output<typeof staffListQuerySchema>) {
  const { status, staffType, q } = query;
  const term = q?.toLowerCase();
  return and(
    eq(payrollStaff.businessId, ctx.businessId),
    status === "all"
      ? undefined
      : status === "active"
        ? isNull(payrollStaff.inactiveOn)
        : isNotNull(payrollStaff.inactiveOn),
    staffType ? eq(payrollStaff.staffType, staffType) : undefined,
    term
      ? sql`(strpos(lower(${payrollStaff.name}), ${term}) > 0 or strpos(${payrollStaff.phone}, ${term}) > 0)`
      : undefined,
  );
}

function nextOffset(offset: number, limit: number, rowCount: number) {
  return rowCount > limit && offset + limit <= 100000 ? offset + limit : null;
}

export function listStaff(ctx: RequestContext, query: z.output<typeof staffListQuerySchema>) {
  return read(ctx, async (tx) => {
    const { offset, limit } = query;
    const rows = await tx
      .select()
      .from(payrollStaff)
      .where(staffFilter(ctx, query))
      .orderBy(asc(payrollStaff.name), asc(payrollStaff.id))
      .limit(limit + 1)
      .offset(offset);
    return staffListResponseSchema.parse({
      staff: rows.slice(0, limit).map(staffView),
      nextOffset: nextOffset(offset, limit, rows.length),
    });
  });
}

export function getStaff(ctx: RequestContext, staffId: string) {
  return read(ctx, async (tx) => staffView(await findStaff(tx, ctx, staffId)));
}

/**
 * enrolledOn is only supplied by a registered device uploading a staff member it
 * added offline; it must fall within the offline enrollment window.
 */
export function createStaff(
  ctx: RequestContext,
  request: z.output<typeof createStaffSchema>,
  enrolledOn?: string,
) {
  if (enrolledOn) {
    const problem = staffEnrollmentProblem(enrolledOn, today());
    if (problem) raise(problem);
  }
  return writeTenantResource(
    ctx,
    "staff.create.v1",
    request.id,
    request,
    staffMemberSchema,
    async (tx) => {
      const { id, name, phone, staffType, pay } = request;
      await ensurePhoneAvailable(tx, ctx, phone, id);
      const [row] = await tx
        .insert(payrollStaff)
        .values({
          businessId: ctx.businessId,
          id,
          name,
          phone,
          staffType,
          pay,
          enrolledOn: enrolledOn ?? today(),
          ...audit(ctx, 1),
        })
        .onConflictDoNothing()
        .returning();
      if (!row) throw conflict("This staff ID or mobile number already exists");
      return { response: staffView(row), events: [staffEvent(row, "create")] };
    },
  );
}

export function updateStaff(
  ctx: RequestContext,
  staffId: string,
  request: z.output<typeof updateStaffSchema>,
) {
  return writeTenantResource(
    ctx,
    "staff.update.v1",
    staffId,
    request,
    staffMemberSchema,
    async (tx) => {
      const current = await findStaff(tx, ctx, staffId);
      assertVersion(current.version, request.baseVersion);
      const { status, ...changes } = request.changes;
      const problem = staffUpdateProblem(
        { ...current, linked: current.managedUserId !== null },
        changes,
      );
      if (problem) raise(problem);
      if (current.managedUserId) {
        if (status && status !== (current.inactiveOn === null ? "active" : "inactive")) {
          const member = await activeMembership(tx, ctx.businessId, current.managedUserId);
          if (member?.role === "staff" || (current.pay === null && changes.pay === undefined))
            throw conflict("Change this staff member's attendance status through Manage Users");
        }
      }
      if (changes.phone) await ensurePhoneAvailable(tx, ctx, changes.phone, staffId);
      const [row] = await tx
        .update(payrollStaff)
        .set({
          ...changes,
          inactiveOn:
            status === "active"
              ? null
              : status === "inactive"
                ? (current.inactiveOn ?? today())
                : current.inactiveOn,
          ...audit(ctx, current.version + 1),
        })
        .where(staffKey(ctx, staffId))
        .returning();
      return { response: staffView(row!), events: [staffEvent(row!, "update")] };
    },
  );
}

function attendanceView(row: typeof staffAttendance.$inferSelect) {
  const { date, code, checkIn, checkOut, overtimeMinutes, overtime, version } = row;
  return staffAttendanceEntrySchema.parse({
    date,
    code,
    checkIn,
    checkOut,
    overtimeMinutes,
    overtime,
    version,
  });
}

export function getDailyAttendance(
  ctx: RequestContext,
  query: z.output<typeof staffDailyQuerySchema>,
) {
  return read(ctx, async (tx) => {
    const { date, offset, limit } = query;
    const filters = and(staffFilter(ctx, query), sql`${payrollStaff.enrolledOn} <= ${date}::date`);
    const join = and(
      eq(staffAttendance.businessId, payrollStaff.businessId),
      eq(staffAttendance.staffId, payrollStaff.id),
      eq(staffAttendance.date, date),
    );
    const rows = await tx
      .select({ staff: payrollStaff, attendance: staffAttendance })
      .from(payrollStaff)
      .leftJoin(staffAttendance, join)
      .where(filters)
      .orderBy(asc(payrollStaff.name), asc(payrollStaff.id))
      .limit(limit + 1)
      .offset(offset);
    const counts = await tx
      .select({ code: staffAttendance.code, count: sql<number>`count(*)::int` })
      .from(payrollStaff)
      .innerJoin(staffAttendance, join)
      .where(filters)
      .groupBy(staffAttendance.code);
    const totals = { P: 0, A: 0, HD: 0, PL: 0, WO: 0 };
    for (const { code, count } of counts) {
      if (code !== null) totals[code] = count;
    }
    return staffDailyResponseSchema.parse({
      date,
      totals,
      nextOffset: nextOffset(offset, limit, rows.length),
      rows: rows.slice(0, limit).map(({ staff, attendance }) => ({
        staff: staffView(staff),
        attendance: attendance === null ? null : attendanceView(attendance),
      })),
    });
  });
}

export function getStaffAttendance(ctx: RequestContext, staffId: string, month: string) {
  return read(ctx, async (tx) => {
    await findStaff(tx, ctx, staffId);
    const rows = await tx
      .select()
      .from(staffAttendance)
      .where(
        and(
          eq(staffAttendance.businessId, ctx.businessId),
          eq(staffAttendance.staffId, staffId),
          sql`${staffAttendance.date} between ${month + "-01"}::date and (${month + "-01"}::date + interval '1 month - 1 day')::date`,
        ),
      )
      .orderBy(asc(staffAttendance.date));
    return staffAttendanceResponseSchema.parse({ entries: rows.map(attendanceView) });
  });
}

async function resolveOvertime(
  tx: Tx,
  ctx: RequestContext,
  staff: typeof payrollStaff.$inferSelect,
  current: Pick<typeof staffAttendance.$inferSelect, "overtime" | "overtimeMinutes"> | undefined,
  request: z.output<typeof putStaffAttendanceSchema>,
): Promise<StaffOvertimeSnapshot | null> {
  const multiplier = request.overtime?.type === "hourly_multiplier" && staff.pay;
  const shiftMinutes = multiplier ? (await readSettings(tx, ctx)).settings.shiftMinutes : 0;
  const resolved = resolveStaffOvertime(staff, current, request, shiftMinutes);
  if ("problem" in resolved) raise(resolved.problem);
  return resolved.overtime;
}

export function saveStaffAttendance(
  ctx: RequestContext,
  staffId: string,
  date: string,
  request: z.output<typeof putStaffAttendanceSchema>,
) {
  return writeTenantResource(
    ctx,
    "staff.attendance.put.v1",
    `${staffId}/${date}`,
    request,
    staffAttendanceEntrySchema,
    async (tx) => {
      const staff = await findStaff(tx, ctx, staffId);
      const dateProblem = staffAttendanceDateProblem(staff, date, today());
      if (dateProblem) raise(dateProblem);
      const key = and(
        eq(staffAttendance.businessId, ctx.businessId),
        eq(staffAttendance.staffId, staffId),
        eq(staffAttendance.date, date),
      );
      const [current] = await tx
        .select({
          version: staffAttendance.version,
          overtime: staffAttendance.overtime,
          overtimeMinutes: staffAttendance.overtimeMinutes,
        })
        .from(staffAttendance)
        .where(key);
      const version = current?.version ?? 0;
      assertVersion(version, request.baseVersion);
      const { code, checkIn, checkOut, overtimeMinutes } = request;
      const overtime = await resolveOvertime(tx, ctx, staff, current, request);
      const values = {
        code,
        checkIn,
        checkOut,
        overtimeMinutes,
        overtime,
        ...audit(ctx, version + 1),
      };
      const [row] = await tx
        .insert(staffAttendance)
        .values({ businessId: ctx.businessId, staffId, date, ...values })
        .onConflictDoUpdate({
          target: [staffAttendance.businessId, staffAttendance.staffId, staffAttendance.date],
          set: values,
        })
        .returning();
      return {
        response: attendanceView(row!),
        events: [
          {
            entity: "staff-attendance",
            entityId: staffId,
            op: version === 0 ? ("create" as const) : ("update" as const),
            version: row!.version,
            payload: { staffId, date, version: row!.version },
          },
        ],
      };
    },
  );
}

async function readSettings(tx: Tx, ctx: RequestContext) {
  const [row] = await tx
    .select()
    .from(staffAttendanceSettings)
    .where(eq(staffAttendanceSettings.businessId, ctx.businessId));
  return staffSettingsResponseSchema.parse({
    version: row?.version ?? 0,
    settings: row?.settings ?? defaultStaffSettings,
  });
}

export function getStaffSettings(ctx: RequestContext) {
  return read(ctx, (tx) => readSettings(tx, ctx));
}

export function saveStaffSettings(
  ctx: RequestContext,
  request: z.output<typeof putStaffSettingsSchema>,
) {
  return writeTenantResource(
    ctx,
    "staff.settings.put.v1",
    ctx.businessId,
    request,
    staffSettingsResponseSchema,
    async (tx) => {
      const current = await readSettings(tx, ctx);
      assertVersion(current.version, request.baseVersion);
      const update = { settings: request.settings, ...audit(ctx, current.version + 1) };
      await tx
        .insert(staffAttendanceSettings)
        .values({ businessId: ctx.businessId, ...update })
        .onConflictDoUpdate({ target: staffAttendanceSettings.businessId, set: update });
      return {
        response: { settings: update.settings, version: update.version },
        events: [
          {
            entity: "staff-settings",
            entityId: ctx.businessId,
            op: current.version === 0 ? ("create" as const) : ("update" as const),
            version: update.version,
            payload: { version: update.version },
          },
        ],
      };
    },
  );
}

/** Every staff member, saved attendance day and the settings, for an owner workspace download. */
export async function readStaffDownload(tx: Tx, ctx: RequestContext) {
  const members = (await tx.select().from(payrollStaff).where(eq(payrollStaff.businessId, ctx.businessId))).map(staffView);
  const days = (
    await tx.select().from(staffAttendance).where(eq(staffAttendance.businessId, ctx.businessId))
  ).map((row) => ({ staffId: row.staffId, ...attendanceView(row) }));
  return { members, days, settings: await readSettings(tx, ctx) };
}
