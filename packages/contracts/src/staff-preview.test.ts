import assert from "node:assert/strict";
import { test } from "node:test";
import {
  staffPreviewDraftSchema,
  staffPaymentPreviewForPeriodSchema,
  staffTimePreviewSchema,
  staffSettingsPreviewSchema,
} from "./staff-preview.ts";

test("staff preview preserves legitimate names, validates money precision and phone, and accepts zero opening", () => {
  const draft = {
    name: "  आशा D’Souza  ",
    phone: "9876543210",
    staffType: "Staff",
    payout: "Monthly",
    salary: "12000.50",
    cycle: 1,
    opening: "0",
    direction: "To Pay",
  };
  assert.equal(staffPreviewDraftSchema.parse(draft).name, "आशा D’Souza");
  for (const patch of [
    { name: " " },
    { phone: "1234" },
    { salary: "0" },
    { salary: "1.001" },
    { opening: "-2" },
    { cycle: 29 },
  ])
    assert.equal(staffPreviewDraftSchema.safeParse({ ...draft, ...patch }).success, false);
});
test("preview payment dates must be real and inside the enrollment period, while optional remarks accept blank", () => {
  const schema = staffPaymentPreviewForPeriodSchema("2026-11-01", "2026-11-28");
  const payment = {
    paymentType: "Salary",
    date: "2026-11-28",
    amount: "0.01",
    method: "Cash",
    remarks: "",
  };
  assert.equal(schema.safeParse(payment).success, true);
  for (const date of ["2026-10-31", "2026-11-29", "2026-02-30", ""])
    assert.equal(schema.safeParse({ ...payment, date }).success, false);
  assert.equal(schema.safeParse({ ...payment, amount: "0.00" }).success, false);
});
test("same-day times reject checkout before checkin and settings require a positive shift", () => {
  assert.equal(staffTimePreviewSchema.safeParse({ checkIn: "", checkOut: "" }).success, true);
  assert.equal(
    staffTimePreviewSchema.safeParse({ checkIn: "09:00", checkOut: "18:00" }).success,
    true,
  );
  for (const value of [
    { checkIn: "", checkOut: "18:00" },
    { checkIn: "09:00", checkOut: "08:00" },
    { checkIn: "24:00", checkOut: "" },
  ])
    assert.equal(staffTimePreviewSchema.safeParse(value).success, false);
  const settings = {
    reminder: false,
    reminderTime: "10:00",
    presentDefault: true,
    hours: 8,
    minutes: 0,
    weeklyOff: [0],
  };
  assert.equal(staffSettingsPreviewSchema.safeParse(settings).success, true);
  assert.equal(staffSettingsPreviewSchema.safeParse({ ...settings, hours: 0 }).success, false);
});
