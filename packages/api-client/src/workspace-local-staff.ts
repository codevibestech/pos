import * as C from "@pos/contracts";
import {
  LocalWorkspaceModel,
  localCompare,
  localConflict,
  localInvalid,
} from "./workspace-local-model.ts";
import {
  resolveStaffOvertime,
  staffAttendanceDateProblem,
  staffEnrollmentProblem,
  staffUpdateProblem,
  type StaffRuleProblem,
} from "./staff-rules.ts";

/**
 * Offline Staff for the owner workspace. Reads mirror the Staff API responses;
 * writes save the same request as a queued upload command and apply it locally.
 */
const raise = (problem: StaffRuleProblem): never =>
  problem.kind === "conflict" ? localConflict(problem.message) : localInvalid(problem.message);

function staffRows(model: LocalWorkspaceModel) {
  return model.all("staff", C.staffMemberSchema);
}
function staffMember(model: LocalWorkspaceModel, id: string) {
  return model.get("staff", C.uuidSchema.parse(id), C.staffMemberSchema);
}
function savedDay(model: LocalWorkspaceModel, staffId: string, date: string) {
  const record = model.records.get(`staff-attendance:${C.staffDayRecordId(staffId, date)}`);
  return record ? C.staffAttendanceRecordSchema.parse(record.value) : undefined;
}
function entry(day: C.StaffAttendanceRecord) {
  const { staffId: _staffId, ...value } = day;
  return C.staffAttendanceEntrySchema.parse(value);
}
function settings(model: LocalWorkspaceModel) {
  const record = model.records.get(`staff-settings:${model.scope.businessId}`);
  return C.staffSettingsResponseSchema.parse(
    record?.value ?? { version: 0, settings: C.defaultStaffSettings },
  );
}
type ListQuery = ReturnType<typeof C.staffListQuerySchema.parse>;
function matching(model: LocalWorkspaceModel, query: ListQuery, enrolledBy?: string) {
  const term = query.q?.toLowerCase();
  return staffRows(model)
    .filter(
      (row) =>
        (query.status === "all" || row.status === query.status) &&
        (!query.staffType || row.staffType === query.staffType) &&
        (!term || row.name.toLowerCase().includes(term) || row.phone.includes(term)) &&
        (!enrolledBy || row.enrolledOn <= enrolledBy),
    )
    .sort((a, b) => localCompare(a.name, b.name) || localCompare(a.id, b.id));
}
function page<T>(rows: T[], query: ListQuery) {
  const next = rows.length > query.offset + query.limit && query.offset + query.limit <= 100000;
  return {
    rows: rows.slice(query.offset, query.offset + query.limit),
    nextOffset: next ? query.offset + query.limit : null,
  };
}
function phoneAvailable(model: LocalWorkspaceModel, phone: string, staffId: string) {
  const owner = staffRows(model).find((row) => row.phone === phone && row.id !== staffId);
  if (owner)
    localConflict(
      owner.source === "manual"
        ? "This mobile number already belongs to a staff member"
        : "This staff member already comes from Manage Users. Open the existing staff profile.",
    );
}

export function readLocalStaff(model: LocalWorkspaceModel, operation: string, args: unknown[]) {
  if (operation === "list") {
    const query = C.staffListQuerySchema.parse(args[0] ?? {});
    const { rows, nextOffset } = page(matching(model, query), query);
    return C.staffListResponseSchema.parse({ staff: rows, nextOffset });
  }
  if (operation === "get") return staffMember(model, String(args[0]));
  if (operation === "daily") {
    const query = C.staffDailyQuerySchema.parse(args[0]);
    const all = matching(model, query, query.date);
    const totals = { P: 0, A: 0, HD: 0, PL: 0, WO: 0 };
    for (const row of all) {
      const code = savedDay(model, row.id, query.date)?.code;
      if (code) totals[code] += 1;
    }
    const { rows, nextOffset } = page(all, query);
    return C.staffDailyResponseSchema.parse({
      date: query.date,
      totals,
      nextOffset,
      rows: rows.map((staff) => {
        const day = savedDay(model, staff.id, query.date);
        return { staff, attendance: day ? entry(day) : null };
      }),
    });
  }
  if (operation === "attendance") {
    const staff = staffMember(model, String(args[0]));
    const { month } = C.staffAttendanceQuerySchema.parse({ month: args[1] });
    const entries = model
      .all("staff-attendance", C.staffAttendanceRecordSchema)
      .filter((day) => day.staffId === staff.id && day.date.startsWith(month + "-"))
      .sort((a, b) => localCompare(a.date, b.date))
      .map(entry);
    return C.staffAttendanceResponseSchema.parse({ entries });
  }
  if (operation === "settings") return settings(model);
  return localInvalid("This staff operation is unavailable.");
}

export function planLocalStaff(
  model: LocalWorkspaceModel,
  code: (typeof C.staffCommandOperations)[number],
  id: string,
  payload: unknown,
): C.LocalSave {
  if (code === "staff.create") {
    const request = C.offlineCreateStaffSchema.parse(payload);
    if (model.records.has(`staff:${request.id}`)) localConflict("This staff ID already exists");
    const enrollment = staffEnrollmentProblem(request.enrolledOn, model.today());
    if (enrollment) raise(enrollment);
    phoneAvailable(model, request.phone, request.id);
    const staff = C.staffMemberSchema.parse({
      id: request.id,
      name: request.name,
      staffType: request.staffType,
      phone: request.phone,
      status: "active",
      enrolledOn: request.enrolledOn,
      inactiveOn: null,
      source: "manual",
      pay: request.pay,
      version: 1,
    });
    return model.command(code, id, request, [model.record("staff", id, staff)], [], [], staff);
  }
  if (code === "staff.update") {
    const request = C.updateStaffSchema.parse(payload);
    const current = staffMember(model, id);
    model.version(current.version, request.baseVersion);
    const { status, ...changes } = request.changes;
    const linked = current.source !== "manual";
    const problem = staffUpdateProblem({ ...current, linked }, changes);
    if (problem) raise(problem);
    if (linked && status && status !== current.status)
      localConflict("Change this staff member's attendance status through Manage Users");
    if (changes.phone) phoneAvailable(model, changes.phone, id);
    const pay = changes.pay ?? current.pay;
    const staff = C.staffMemberSchema.parse({
      ...current,
      ...changes,
      pay,
      status: status ?? current.status,
      inactiveOn:
        status === "active"
          ? null
          : status === "inactive"
            ? (current.inactiveOn ?? model.today())
            : current.inactiveOn,
      source: linked ? (pay === null ? "manage_users" : "linked") : "manual",
      version: current.version + 1,
    });
    return model.command(code, id, request, [model.record("staff", id, staff)], [], [], staff);
  }
  if (code === "staff.attendance") {
    const request = C.staffAttendanceCommandSchema.parse(payload);
    const staff = staffMember(model, id);
    const dateProblem = staffAttendanceDateProblem(staff, request.date, model.today());
    if (dateProblem) raise(dateProblem);
    const current = savedDay(model, id, request.date);
    model.version(current?.version ?? 0, request.baseVersion);
    const resolved = resolveStaffOvertime(
      staff,
      current,
      request,
      settings(model).settings.shiftMinutes,
    );
    if ("problem" in resolved) return raise(resolved.problem);
    const day = C.staffAttendanceRecordSchema.parse({
      staffId: id,
      date: request.date,
      code: request.code,
      checkIn: request.checkIn,
      checkOut: request.checkOut,
      overtimeMinutes: request.overtimeMinutes,
      overtime: resolved.overtime,
      version: (current?.version ?? 0) + 1,
    });
    const dayId = C.staffDayRecordId(id, request.date);
    return model.command(
      code,
      id,
      request,
      [model.record("staff-attendance", dayId, day)],
      [],
      [],
      entry(day),
      [dayId],
    );
  }
  const request = C.putStaffSettingsSchema.parse(payload);
  if (id !== model.scope.businessId) localInvalid("Select this business before saving.");
  const current = settings(model);
  model.version(current.version, request.baseVersion);
  const saved = C.staffSettingsResponseSchema.parse({
    version: current.version + 1,
    settings: request.settings,
  });
  return model.command(
    code,
    id,
    request,
    [model.record("staff-settings", id, saved)],
    [],
    [],
    saved,
  );
}

/**
 * Turn a Staff client call into a validated command. Returns null for reads.
 * New staff get today's India date as their offline enrollment date.
 */
export function localStaffCommand(
  model: LocalWorkspaceModel,
  operation: C.StaffWorkspaceOperation,
  args: unknown[],
): { code: (typeof C.staffCommandOperations)[number]; id: string; payload: unknown } | null {
  const object = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : localInvalid("Supply a mutation request.");
  if (operation === "create") {
    const body = object(args[0]);
    const request = C.createStaffSchema.parse(body);
    // An exact retry keeps the enrollment date it was first saved with.
    const prior = model.data.commands.find(
      (row) => row.save.command.mutationId === request.mutationId,
    )?.save.command.payload as { enrolledOn?: string } | undefined;
    return {
      code: "staff.create",
      id: request.id,
      payload: { ...request, enrolledOn: prior?.enrolledOn ?? model.today() },
    };
  }
  if (operation === "update")
    return { code: "staff.update", id: C.uuidSchema.parse(args[0]), payload: object(args[1]) };
  if (operation === "saveAttendance") {
    const params = C.staffAttendanceParamsSchema.parse({ staffId: args[0], date: args[1] });
    return {
      code: "staff.attendance",
      id: params.staffId,
      payload: { ...object(args[2]), date: params.date },
    };
  }
  if (operation === "saveSettings")
    return { code: "staff.settings", id: model.scope.businessId, payload: object(args[0]) };
  return null;
}
