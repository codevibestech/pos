import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as C from "@pos/contracts";
import { executeLocalWorkspace } from "./workspace-local.ts";
import { staffEnrollmentProblem } from "./staff-rules.ts";

const now = "2026-12-08T10:00:00.000Z"; // India date 2026-12-08
function workspace() {
  const scope = { userId: randomUUID(), businessId: randomUUID() };
  const data: C.LocalWorkspaceData = { records: [], stock: [], ledger: [], commands: [] };
  const run = (operation: string, args: unknown[] = [], at = now) =>
    executeLocalWorkspace({
      area: "staff",
      operation,
      args,
      scope,
      now: at,
      newId: randomUUID,
      read: () => data,
      commit: (save) => {
        data.commands.push({ save, status: "pending", reconciled: false });
      },
    });
  const add = (name: string, phone: string, pay: unknown = null) => {
    const id = randomUUID();
    return C.staffMemberSchema.parse(
      run("create", [
        {
          id,
          mutationId: randomUUID(),
          name,
          staffType: "Staff",
          phone,
          pay: pay ?? {
            payout: "Monthly",
            salaryPaise: 3000000,
            cycleDay: 1,
            openingBalancePaise: 0,
          },
        },
      ]),
    );
  };
  const mark = (staffId: string, date: string, body: Record<string, unknown>) =>
    C.staffAttendanceEntrySchema.parse(
      run("saveAttendance", [
        staffId,
        date,
        {
          mutationId: randomUUID(),
          baseVersion: 0,
          checkIn: null,
          checkOut: null,
          overtimeMinutes: 0,
          ...body,
        },
      ]),
    );
  return { scope, data, run, add, mark };
}

test("offline Add Staff saves today's enrollment date and queues the upload form", () => {
  const w = workspace();
  const staff = w.add("Asha", "9876543210");
  assert.equal(staff.enrolledOn, "2026-12-08");
  assert.equal(staff.source, "manual");
  assert.equal(staff.phone, "+919876543210");
  const command = w.data.commands[0]!.save.command;
  assert.equal(command.operation, "staff.create");
  assert.equal((command.payload as unknown as { enrolledOn: string }).enrolledOn, "2026-12-08");
  assert.throws(() => w.add("Other", "9876543210"), /already belongs/);
  // An exact retry a day later keeps the original enrollment date instead of conflicting.
  const retry = w.data.commands[0]!.save.command.payload as Record<string, unknown>;
  const { enrolledOn: _date, ...input } = retry;
  const again = C.staffMemberSchema.parse(w.run("create", [input], "2026-12-09T10:00:00.000Z"));
  assert.equal(again.enrolledOn, "2026-12-08");
  assert.equal(w.data.commands.length, 1);
});

test("local reads mirror the Staff API: list, daily totals, month and settings defaults", () => {
  const w = workspace();
  const a = w.add("Bina", "9000000001");
  const b = w.add("Arun", "9000000002");
  w.mark(a.id, "2026-12-08", { code: "P" });
  w.mark(b.id, "2026-12-08", { code: "A" });
  const list = C.staffListResponseSchema.parse(w.run("list", [{ limit: 1 }]));
  assert.deepEqual(
    list.staff.map((row) => row.name),
    ["Arun"],
  );
  assert.equal(list.nextOffset, 1);
  const daily = C.staffDailyResponseSchema.parse(w.run("daily", [{ date: "2026-12-08" }]));
  assert.deepEqual(daily.totals, { P: 1, A: 1, HD: 0, PL: 0, WO: 0 });
  assert.equal(daily.rows.find((row) => row.staff.id === a.id)?.attendance?.code, "P");
  // Staff enrolled after the chosen date are excluded, as on the API.
  assert.equal(
    C.staffDailyResponseSchema.parse(w.run("daily", [{ date: "2026-12-07" }])).rows.length,
    0,
  );
  const month = C.staffAttendanceResponseSchema.parse(w.run("attendance", [a.id, "2026-12"]));
  assert.deepEqual(
    month.entries.map((row) => [row.date, row.code, row.version]),
    [["2026-12-08", "P", 1]],
  );
  assert.deepEqual(C.staffSettingsResponseSchema.parse(w.run("settings")), {
    version: 0,
    settings: C.defaultStaffSettings,
  });
});

test("attendance uses shared rules: versions, dates, overtime pricing and settings", () => {
  const w = workspace();
  const staff = w.add("Chitra", "9000000003", {
    payout: "Daily",
    salaryPaise: 80000,
    cycleDay: 1,
    openingBalancePaise: 0,
  });
  assert.throws(() => w.mark(staff.id, "2026-12-07", { code: "P" }), /enrollment through today/);
  assert.throws(() => w.mark(staff.id, "2026-12-09", { code: "P" }), /enrollment through today/);
  w.run("saveSettings", [
    {
      mutationId: randomUUID(),
      baseVersion: 0,
      settings: { presentDefault: true, shiftMinutes: 480, weeklyOff: [0] },
    },
  ]);
  const day = w.mark(staff.id, "2026-12-08", {
    code: "P",
    overtimeMinutes: 60,
    overtime: { type: "hourly_multiplier", multiplier: 2 },
  });
  // ₹800/day over an 8-hour shift is ₹100/hour; double time for one hour is ₹200.
  assert.equal(day.overtime?.amountPaise, 20000);
  assert.throws(() => w.mark(staff.id, "2026-12-08", { code: "A" }), /changed locally/);
  const cleared = C.staffAttendanceEntrySchema.parse(
    w.run("saveAttendance", [
      staff.id,
      "2026-12-08",
      {
        mutationId: randomUUID(),
        baseVersion: 1,
        code: null,
        checkIn: null,
        checkOut: null,
        overtimeMinutes: 0,
        overtime: null,
      },
    ]),
  );
  assert.equal(cleared.version, 2);
  assert.equal(cleared.overtime, null);
});

test("attendance days queue independently while waiting for their staff profile", () => {
  const w = workspace();
  const staff = w.add("Dev", "9000000004");
  const create = w.data.commands[0]!.save.command.mutationId;
  w.run(
    "update",
    [staff.id, { mutationId: randomUUID(), baseVersion: 1, changes: { name: "Dev Kumar" } }],
    "2026-12-09T10:00:00.000Z",
  );
  const rename = w.data.commands[1]!.save.command;
  assert.deepEqual(rename.dependsOn, [create]);
  w.mark(staff.id, "2026-12-08", { code: "P" });
  const first = w.data.commands[2]!.save.command;
  w.run(
    "saveAttendance",
    [
      staff.id,
      "2026-12-09",
      {
        mutationId: randomUUID(),
        baseVersion: 0,
        code: "A",
        checkIn: null,
        checkOut: null,
        overtimeMinutes: 0,
      },
    ],
    "2026-12-09T10:00:00.000Z",
  );
  const second = w.data.commands[3]!.save.command;
  w.run("saveAttendance", [
    staff.id,
    "2026-12-08",
    {
      mutationId: randomUUID(),
      baseVersion: 1,
      code: "HD",
      checkIn: null,
      checkOut: null,
      overtimeMinutes: 0,
    },
  ]);
  const sameDay = w.data.commands[4]!.save.command;
  // Each day waits for the latest profile change; only a re-save of the same day waits for that day.
  assert.deepEqual(first.dependsOn, [rename.mutationId]);
  assert.deepEqual(second.dependsOn, [rename.mutationId]);
  assert.deepEqual([...sameDay.dependsOn].sort(), [rename.mutationId, first.mutationId].sort());
  // A later profile edit does not wait for attendance.
  w.run("update", [
    staff.id,
    { mutationId: randomUUID(), baseVersion: 2, changes: { staffType: "Salesman" } },
  ]);
  assert.deepEqual(w.data.commands[5]!.save.command.dependsOn, [rename.mutationId]);
});

test("linked staff keep Manage Users status and mobile, but accept first pay setup", () => {
  const w = workspace();
  const id = randomUUID();
  w.data.records.push(
    C.localRecordSchema.parse({
      entity: "staff",
      recordId: id,
      version: 3,
      value: {
        id,
        name: "Linked member",
        staffType: "Staff",
        phone: "+919000000005",
        status: "active",
        enrolledOn: "2026-12-01",
        inactiveOn: null,
        source: "manage_users",
        pay: null,
        version: 3,
      },
    }),
  );
  const change = (changes: Record<string, unknown>, baseVersion = 3) =>
    w.run("update", [id, { mutationId: randomUUID(), baseVersion, changes }]);
  assert.throws(() => change({ status: "inactive" }), /through Manage Users/);
  assert.throws(() => change({ phone: "9000000006" }), /linked to Manage Users/);
  const paid = C.staffMemberSchema.parse(
    change({
      pay: { payout: "Monthly", salaryPaise: 1000000, cycleDay: 5, openingBalancePaise: 0 },
    }),
  );
  assert.equal(paid.source, "linked");
  assert.throws(
    () =>
      change({ pay: { payout: "Daily", salaryPaise: 1, cycleDay: 1, openingBalancePaise: 0 } }, 4),
    /already configured/,
  );
  // Attendance for linked staff works offline.
  assert.equal(w.mark(id, "2026-12-08", { code: "P" }).code, "P");
});

test("offline enrollment window accepts today back seven days and never the future", () => {
  assert.equal(staffEnrollmentProblem("2026-12-08", "2026-12-08"), null);
  assert.equal(staffEnrollmentProblem("2026-12-01", "2026-12-08"), null);
  assert.match(staffEnrollmentProblem("2026-11-30", "2026-12-08")!.message, /within 7 days/);
  assert.match(staffEnrollmentProblem("2026-12-09", "2026-12-08")!.message, /future/);
});

test("staff records round-trip the contract: day keys, permissions and download capability", () => {
  const staffId = randomUUID();
  const day = {
    staffId,
    date: "2026-12-08",
    code: "P",
    checkIn: null,
    checkOut: null,
    overtimeMinutes: 0,
    overtime: null,
    version: 1,
  };
  assert.ok(
    C.localRecordSchema.safeParse({
      entity: "staff-attendance",
      recordId: `${staffId}/2026-12-08`,
      version: 1,
      value: day,
    }).success,
  );
  assert.ok(
    !C.localRecordSchema.safeParse({
      entity: "staff-attendance",
      recordId: `${staffId}/2026-12-09`,
      version: 1,
      value: day,
    }).success,
  );
  assert.ok(
    !C.localRecordSchema.safeParse({
      entity: "staff-attendance",
      recordId: staffId,
      version: 1,
      value: day,
    }).success,
  );
  assert.ok(!C.offlinePermissionsForRole("owner", true).includes("staff.attendance"));
  assert.ok(C.offlinePermissionsForRole("owner", true, true).includes("staff.attendance"));
  assert.deepEqual(C.offlinePermissionsForRole("staff", true, true), ["workspace.read"]);
  assert.ok(!C.downloadDatasetsForCapabilities(true).includes("staff"));
  assert.ok(C.downloadDatasetsForCapabilities(true, true).includes("staff-attendance"));
  assert.deepEqual(C.downloadDatasetsForEvents(["staff-attendance"], true, true), [
    "staff-attendance",
  ]);
  assert.deepEqual(C.downloadDatasetsForEvents(["staff"], true, false), []);
});
