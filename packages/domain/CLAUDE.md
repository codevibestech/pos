# packages/domain

Read the root `CLAUDE.md` first.

**Every app imports this package. A bug here is a wrong number on somebody's
GST filing.** Treat changes here with more care than anywhere else in the repo.

---

## Rules

- **Pure functions only.** No database, no network, no `Date.now()`, no config
  lookup, no environment access. Same inputs must give identical outputs on
  every platform, forever — that is what lets an offline bill and its
  server-side copy be guaranteed to agree.
- **Integer arithmetic only.** All money math goes through `mulDiv`, which runs
  the intermediate product through BigInt so `qty × rate` cannot lose precision
  past 2^53.
- **No dependencies.** This package runs in Node, React Native and Electron. It
  has none today; keep it that way.
- **Every change ships with a test.** `pnpm --filter @pos/domain test` must be
  green before and after.

## When changing tax logic

GST rates change by government notification, with effective dates. A rate change
must not silently rewrite historical invoices.

Old invoices store their own computed tax breakdown on the line. This package
computes; it never looks up "the current rate". If you are adding rate lookup
here, you are in the wrong place.

## Rounding is a contract, not a detail

- `mulDiv` rounds half away from zero.
- `roundToRupee` implements Section 170 of the CGST Act.
- `splitHalf` guarantees CGST + SGST equals the GST charged exactly — on odd
  paise the second half takes the extra one.

Changing any of these changes totals on bills that are already printed. Do not
adjust rounding to make a test pass; work out which one is actually right.

## Changes here need all three developers

`.github/CODEOWNERS` enforces it. This package is the shared contract between
four apps — a change is a team decision, not a solo one.
