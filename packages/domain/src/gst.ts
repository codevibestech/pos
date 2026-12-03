/**
 * GST calculation. This is the single implementation for every app.
 *
 * Deliberately a pure function: no database, no clock, no config lookup.
 * The mobile app, the desktop app and the API all call this with the same
 * inputs and get byte-identical outputs, which is the only way an offline
 * bill and its server-side copy can be guaranteed to agree.
 */

import { BP, QTY_SCALE, applyRate, mulDiv, roundToRupee, splitHalf, sumPaise } from "./money.ts";

/**
 * Intra-state supply splits GST into CGST + SGST.
 * Inter-state supply charges a single IGST.
 * Decided by comparing the seller's and buyer's state codes, not by distance.
 */
export type SupplyType = "intra" | "inter";

export interface InvoiceLine {
  /** Quantity scaled by 1000. 1.5 kg is 1500. */
  qtyMilli: number;
  /** Price per unit in paise. */
  ratePaise: number;
  /** GST rate in basis points. 18% is 1800. */
  gstRateBp: number;
  /** Compensation cess in basis points, if any. */
  cessRateBp?: number;
  /** Discount as a rate, in basis points. 10% is 1000. */
  discountBp?: number;
  /** Discount as a flat amount in paise. Pass this or discountBp, not both. */
  discountPaise?: number;
  /** True when ratePaise already includes GST and cess, and they must be backed out. */
  rateIsInclusive?: boolean;
}

export interface LineTax {
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  /** taxable + tax + cess for this line. */
  totalPaise: number;
}

export interface InvoiceTotals {
  lines: LineTax[];
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  /** Sum of the lines, before rounding to the nearest rupee. */
  subTotalPaise: number;
  /** Signed adjustment applied to reach totalPaise. Print this on the invoice. */
  roundOffPaise: number;
  /** What the customer actually pays. */
  totalPaise: number;
}

export function calcLine(line: InvoiceLine, supply: SupplyType): LineTax {
  if (line.discountBp !== undefined && line.discountPaise !== undefined) {
    throw new TypeError("calcLine: pass discountBp or discountPaise, not both");
  }
  const cessRateBp = line.cessRateBp ?? 0;
  if (line.gstRateBp < 0 || cessRateBp < 0) {
    throw new RangeError("calcLine: tax rates cannot be negative");
  }

  const grossPaise = mulDiv(line.qtyMilli, line.ratePaise, QTY_SCALE);
  const discountPaise = line.discountPaise ?? applyRate(grossPaise, line.discountBp ?? 0);
  const netPaise = grossPaise - discountPaise;

  const combinedRateBp = line.gstRateBp + cessRateBp;
  const taxablePaise = line.rateIsInclusive
    ? mulDiv(netPaise, BP, BP + combinedRateBp)
    : netPaise;

  // Use the tax already included in the net price. Reapplying rates to the
  // rounded taxable value can add or lose a paisa.
  const includedTaxPaise = netPaise - taxablePaise;
  const cessPaise = line.rateIsInclusive && combinedRateBp > 0
    ? mulDiv(includedTaxPaise, cessRateBp, combinedRateBp)
    : applyRate(taxablePaise, cessRateBp);
  const gstPaise = line.rateIsInclusive
    ? includedTaxPaise - cessPaise
    : applyRate(taxablePaise, line.gstRateBp);

  const [cgstPaise, sgstPaise] = supply === "intra" ? splitHalf(gstPaise) : [0, 0];
  const igstPaise = supply === "inter" ? gstPaise : 0;

  return {
    grossPaise,
    discountPaise,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    cessPaise,
    totalPaise: taxablePaise + gstPaise + cessPaise,
  };
}

export function calcInvoice(
  lines: readonly InvoiceLine[],
  supply: SupplyType,
  opts: { roundOff?: boolean } = {},
): InvoiceTotals {
  const calculated = lines.map((line) => calcLine(line, supply));
  const sum = (pick: (t: LineTax) => number) =>
    sumPaise(calculated.map(pick));

  const subTotalPaise = sum((t) => t.totalPaise);
  const totalPaise = opts.roundOff === false ? subTotalPaise : roundToRupee(subTotalPaise);

  return {
    lines: calculated,
    taxablePaise: sum((t) => t.taxablePaise),
    cgstPaise: sum((t) => t.cgstPaise),
    sgstPaise: sum((t) => t.sgstPaise),
    igstPaise: sum((t) => t.igstPaise),
    cessPaise: sum((t) => t.cessPaise),
    subTotalPaise,
    roundOffPaise: totalPaise - subTotalPaise,
    totalPaise,
  };
}
