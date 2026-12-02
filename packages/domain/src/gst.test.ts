import { test } from "node:test";
import assert from "node:assert/strict";

import { mulDiv, roundToRupee, splitHalf, formatINR } from "./money.ts";
import { calcLine, calcInvoice } from "./gst.ts";

test("mulDiv rounds half away from zero", () => {
  assert.equal(mulDiv(1, 1, 2), 1);    // 0.5  -> 1
  assert.equal(mulDiv(3, 1, 2), 2);    // 1.5  -> 2
  assert.equal(mulDiv(1, 1, 3), 0);    // 0.33 -> 0
  assert.equal(mulDiv(-1, 1, 2), -1);  // -0.5 -> -1
});

test("mulDiv refuses floats and division by zero", () => {
  assert.throws(() => mulDiv(1.5, 2, 1), TypeError);
  assert.throws(() => mulDiv(1, 2, 0), RangeError);
});

test("mulDiv stays exact past 2^53", () => {
  // 10^10 paise * 1800 bp overflows a double as an intermediate product.
  assert.equal(mulDiv(10_000_000_000, 1800, 10_000), 1_800_000_000);
});

test("roundToRupee rounds half up, in both directions", () => {
  assert.equal(roundToRupee(149), 100);
  assert.equal(roundToRupee(150), 200);
  assert.equal(roundToRupee(-150), -200);
  assert.equal(roundToRupee(200), 200);
});

test("2 units at Rs. 100, 18% intra-state", () => {
  const t = calcLine({ qtyMilli: 2000, ratePaise: 10_000, gstRateBp: 1800 }, "intra");
  assert.equal(t.taxablePaise, 20_000);   // Rs. 200
  assert.equal(t.cgstPaise, 1_800);       // Rs. 18
  assert.equal(t.sgstPaise, 1_800);       // Rs. 18
  assert.equal(t.igstPaise, 0);
  assert.equal(t.totalPaise, 23_600);     // Rs. 236
});

test("inter-state charges IGST and no CGST/SGST", () => {
  const t = calcLine({ qtyMilli: 2000, ratePaise: 10_000, gstRateBp: 1800 }, "inter");
  assert.equal(t.igstPaise, 3_600);
  assert.equal(t.cgstPaise, 0);
  assert.equal(t.sgstPaise, 0);
  assert.equal(t.totalPaise, 23_600);     // same total either way
});

test("CGST + SGST always equals the GST charged, even on odd paise", () => {
  const t = calcLine({ qtyMilli: 1000, ratePaise: 10_005, gstRateBp: 1800 }, "intra");
  assert.equal(t.cgstPaise + t.sgstPaise, 1_801);   // odd: 900 + 901
  assert.equal(t.cgstPaise, 900);
  assert.equal(t.sgstPaise, 901);
  assert.equal(splitHalf(1_801)[0] + splitHalf(1_801)[1], 1_801);
});

test("inclusive GST and cess reconcile to the discounted price in paise", () => {
  const input = { qtyMilli: 1000, ratePaise: 10100, discountPaise: 100, gstRateBp: 1800, rateIsInclusive: true };
  const intra = calcLine(input, "intra");
  assert.equal(intra.taxablePaise, 8475);
  assert.equal(intra.cgstPaise, 762);
  assert.equal(intra.sgstPaise, 763);
  assert.equal(intra.totalPaise, 10000);

  const inter = calcLine(input, "inter");
  assert.equal(inter.igstPaise, 1525);
  assert.equal(inter.totalPaise, 10000);

  const withCess = calcLine({ ...input, cessRateBp: 1000 }, "inter");
  assert.equal(withCess.taxablePaise, 7813);
  assert.equal(withCess.cessPaise, 781);
  assert.equal(withCess.igstPaise, 1406);
  assert.equal(withCess.totalPaise, 10000);

  const tiny = calcLine({ ...input, ratePaise: 1, discountPaise: 0, gstRateBp: 10000 }, "intra");
  assert.equal(tiny.cgstPaise + tiny.sgstPaise, 0);
  assert.equal(tiny.totalPaise, 1);
});

test("an inclusive rate backs the tax out exactly", () => {
  const t = calcLine(
    { qtyMilli: 1000, ratePaise: 11_800, gstRateBp: 1800, rateIsInclusive: true },
    "intra",
  );
  assert.equal(t.taxablePaise, 10_000);   // Rs. 100
  assert.equal(t.cgstPaise + t.sgstPaise, 1_800);
  assert.equal(t.totalPaise, 11_800);     // back to the shelf price
});

test("fractional quantity: 1.5 kg at Rs. 99.50", () => {
  const t = calcLine({ qtyMilli: 1500, ratePaise: 9_950, gstRateBp: 500 }, "intra");
  assert.equal(t.grossPaise, 14_925);     // Rs. 149.25
  assert.equal(t.cgstPaise + t.sgstPaise, 746);
});

test("percentage discount comes off before tax", () => {
  const t = calcLine(
    { qtyMilli: 1000, ratePaise: 10_000, gstRateBp: 1800, discountBp: 1000 },
    "intra",
  );
  assert.equal(t.discountPaise, 1_000);   // 10% of Rs. 100
  assert.equal(t.taxablePaise, 9_000);
  assert.equal(t.totalPaise, 10_620);
});

test("two ways of expressing a discount cannot be combined", () => {
  assert.throws(
    () =>
      calcLine(
        { qtyMilli: 1000, ratePaise: 10_000, gstRateBp: 1800, discountBp: 100, discountPaise: 50 },
        "intra",
      ),
    TypeError,
  );
});

test("invoice total rounds to the nearest rupee and reports the adjustment", () => {
  const inv = calcInvoice(
    [{ qtyMilli: 3000, ratePaise: 33_361, gstRateBp: 1800 }],
    "intra",
  );
  assert.equal(inv.subTotalPaise, 118_098);
  assert.equal(inv.roundOffPaise, 2);
  assert.equal(inv.totalPaise, 118_100);
  assert.equal(formatINR(inv.totalPaise), "₹1,181.00");
});

test("round-off can be switched off", () => {
  const lines = [{ qtyMilli: 3000, ratePaise: 33_361, gstRateBp: 1800 }];
  const inv = calcInvoice(lines, "intra", { roundOff: false });
  assert.equal(inv.totalPaise, 118_098);
  assert.equal(inv.roundOffPaise, 0);
});

test("totals reconcile against the lines", () => {
  const inv = calcInvoice(
    [
      { qtyMilli: 2000, ratePaise: 10_000, gstRateBp: 1800 },
      { qtyMilli: 1500, ratePaise: 9_950, gstRateBp: 500 },
      { qtyMilli: 1000, ratePaise: 10_005, gstRateBp: 1200, discountBp: 500 },
    ],
    "intra",
  );
  const tax = inv.cgstPaise + inv.sgstPaise + inv.igstPaise + inv.cessPaise;
  assert.equal(inv.taxablePaise + tax, inv.subTotalPaise);
  assert.equal(inv.subTotalPaise + inv.roundOffPaise, inv.totalPaise);
});

test("the same bill computes identically every time", () => {
  // The whole reason this package exists: the phone and the counter PC run
  // this code and must agree to the paise.
  const lines = [
    { qtyMilli: 2500, ratePaise: 14_999, gstRateBp: 1800 },
    { qtyMilli: 1333, ratePaise: 7_777, gstRateBp: 500, discountBp: 333 },
  ];
  assert.deepEqual(calcInvoice(lines, "intra"), calcInvoice(lines, "intra"));
  assert.equal(calcInvoice(lines, "intra").totalPaise, calcInvoice(lines, "inter").totalPaise);
});
