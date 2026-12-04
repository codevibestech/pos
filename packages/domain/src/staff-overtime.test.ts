import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateStaffOvertime } from "./staff-overtime.ts";

test("overtime uses integer paise and rounds the total once", () => {
  assert.deepEqual(
    calculateStaffOvertime({
      type: "hourly_multiplier",
      multiplier: 1.5,
      salaryPaise: 900000,
      payout: "Monthly",
      shiftMinutes: 480,
      minutes: 60,
    }),
    { hourlyRatePaise: 5625, amountPaise: 5625 },
  );
  assert.deepEqual(
    calculateStaffOvertime({
      type: "hourly_multiplier",
      multiplier: 1,
      salaryPaise: 5,
      payout: "Daily",
      shiftMinutes: 120,
      minutes: 110,
    }),
    { hourlyRatePaise: 3, amountPaise: 5 },
  );
  assert.deepEqual(
    calculateStaffOvertime({
      type: "hourly_custom",
      hourlyRatePaise: 3750,
      minutes: 15,
    }),
    { amountPaise: 938 },
  );
  assert.deepEqual(
    calculateStaffOvertime({
      type: "fixed",
      fixedAmountPaise: 1500,
    }),
    { amountPaise: 1500 },
  );
});
