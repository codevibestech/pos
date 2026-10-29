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

## Consuming this package

It ships TypeScript source with no build step, and its relative imports carry
explicit `.ts` extensions so Node can run the tests directly.

That means every consumer needs `allowImportingTsExtensions: true` in its
tsconfig. It is safe wherever `tsc` only type-checks and a bundler does the
emitting — Metro for mobile, Vite for desktop and web — and where the app emits
with `tsc`, pair it with `rewriteRelativeImportExtensions: true`, as `apps/api`
does.

Do not "fix" this by dropping the extensions. Extensionless relative imports do
not resolve under Node's ESM loader, which would mean adding a bundler just to
run the tests of a package that deliberately has zero dependencies.

## Changes here need all three developers

`.github/CODEOWNERS` enforces it. This package is the shared contract between
four apps — a change is a team decision, not a solo one.

## Shared-first responsibility

Read docs/shared-code.md. Financial-year and invoice-number formatting and exact
numeric input scaling also live here. Supply calendar components explicitly;
platform clock/timezone access stays in the app adapter. Reuse these exports,
never duplicate them in a client/server. Transport schemas belong in
@pos/contracts, not this dependency-free package. Routine extraction is authorized
by the user's standing policy; preserve behavior, test before/after, and retain
normal team review.
