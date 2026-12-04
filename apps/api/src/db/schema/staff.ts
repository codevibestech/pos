import type { z } from "zod";
import type {
  staffMemberSchema,
  staffSettingsValuesSchema,
  staffAttendanceEntrySchema,
} from "@pos/contracts";
import {
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { businesses } from "./businesses.ts";
import { users } from "./auth.ts";

type Staff = z.output<typeof staffMemberSchema>;
type Attendance = z.output<typeof staffAttendanceEntrySchema>;

const auditColumns = () => ({
  version: integer("version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  updatedByUserId: uuid("updated_by_user_id")
    .notNull()
    .references(() => users.id),
});

export const payrollStaff = pgTable(
  "payroll_staff",
  {
    id: uuid("id").notNull(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    staffType: text("staff_type").$type<Staff["staffType"]>().notNull(),
    enrolledOn: date("enrolled_on").notNull(),
    inactiveOn: date("inactive_on"),
    pay: jsonb("pay").$type<NonNullable<Staff["pay"]>>(),
    managedUserId: uuid("managed_user_id").references(() => users.id),
    ...auditColumns(),
  },
  (t) => [
    primaryKey({ columns: [t.businessId, t.id] }),
    unique("payroll_staff_business_managed_user_key").on(t.businessId, t.managedUserId),
    unique("payroll_staff_business_phone_key").on(t.businessId, t.phone),
    index("payroll_staff_business_name_idx").on(t.businessId, t.name, t.id),
  ],
);

export const staffAttendance = pgTable(
  "staff_attendance",
  {
    businessId: uuid("business_id").notNull(),
    staffId: uuid("staff_id").notNull(),
    date: date("date").notNull(),
    code: text("code").$type<Exclude<Attendance["code"], null>>(),
    checkIn: text("check_in"),
    checkOut: text("check_out"),
    overtimeMinutes: integer("overtime_minutes").notNull(),
    overtime: jsonb("overtime").$type<NonNullable<Attendance["overtime"]>>(),
    ...auditColumns(),
  },
  (t) => [
    primaryKey({ columns: [t.businessId, t.staffId, t.date] }),
    foreignKey({
      columns: [t.businessId, t.staffId],
      foreignColumns: [payrollStaff.businessId, payrollStaff.id],
    }),
  ],
);

export const staffAttendanceSettings = pgTable("staff_attendance_settings", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id),
  settings: jsonb("settings").$type<z.output<typeof staffSettingsValuesSchema>>().notNull(),
  ...auditColumns(),
});
