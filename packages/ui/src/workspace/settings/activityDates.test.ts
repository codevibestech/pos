import assert from "node:assert/strict";
import { test } from "node:test";
import { activityDateBounds, activityInRange, activityToday, defaultActivityDateRange } from "./activityDates.ts";

test("activity presets use India calendar days and an exclusive end", () => {
  const today = activityToday(new Date("2026-12-02T20:00:00Z"));
  assert.equal(today, "2026-12-03");
  assert.deepEqual(activityDateBounds(defaultActivityDateRange, today), {
    from: "2026-11-03T18:30:00.000Z",
    to: "2026-12-03T18:30:00.000Z",
  });
  const custom = activityDateBounds({ period: "Custom", from: "2024-02-29", to: "2024-02-29" }, today);
  assert.deepEqual(custom, { from: "2024-02-28T18:30:00.000Z", to: "2024-02-29T18:30:00.000Z" });
  assert.equal(activityInRange("2024-02-29T00:00:00+05:30", custom), true);
  assert.equal(activityInRange("2024-03-01T00:00:00+05:30", custom), false);
});
