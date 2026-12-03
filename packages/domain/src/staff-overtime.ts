import { mulDiv } from "./money.ts";

type OvertimePricing =
  | { type: "fixed"; fixedAmountPaise: number }
  | { type: "hourly_custom"; hourlyRatePaise: number; minutes: number }
  | {
      type: "hourly_multiplier";
      multiplier: 1 | 1.5 | 2;
      minutes: number;
      salaryPaise: number;
      payout: "Monthly" | "Daily";
      shiftMinutes: number;
    };

export function calculateStaffOvertime(
  input: Extract<OvertimePricing, { type: "hourly_multiplier" }>,
): { amountPaise: number; hourlyRatePaise: number };
export function calculateStaffOvertime(
  input: Exclude<OvertimePricing, { type: "hourly_multiplier" }>,
): { amountPaise: number };
export function calculateStaffOvertime(input: OvertimePricing) {
  if (input.type === "fixed") return { amountPaise: input.fixedAmountPaise };
  if (input.type === "hourly_custom") {
    return { amountPaise: mulDiv(input.hourlyRatePaise, input.minutes, 60) };
  }
  const numerator = input.multiplier * 2;
  const denominator = (input.payout === "Monthly" ? 30 : 1) * input.shiftMinutes * 2;
  return {
    hourlyRatePaise: mulDiv(input.salaryPaise, numerator * 60, denominator),
    // Compute from the exact salary fraction and round once after applying duration.
    amountPaise: mulDiv(input.salaryPaise, numerator * input.minutes, denominator),
  };
}
