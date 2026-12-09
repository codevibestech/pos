# Shared code and AI responsibilities

This is the team's standing policy for all existing and new work. Every coding
agent must search common code before writing logic in an app. If portable logic
or a contract is missing, implement it in the appropriate shared package and
import it into the consumers in the same change. Do not wait for another team
member to remove a duplicate later.

## Source-of-truth map

| Package           | Owns                                                                                                                                                                                                                                                                                                                                              | Consumers                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `@pos/ui`         | Shared React design system, workspace views and injectable UI/auth adapters                                                                                                                                                                                                                                                                       | Web and desktop                                                  |
| `@pos/contracts`  | Phone/password/OTP/GSTIN/PAN validators, roles/platforms, auth/profile/invoice-settings schemas and inferred types, catalogs, invoice preference defaults/merge/terms resolution, registration consistency, item and Manage Users contracts, fixed role catalog, invitation/activity filters, sync limits/envelopes, errors and route definitions | API, mobile, web and desktop                                     |
| `@pos/domain`     | Integer money/GST calculations, exact decimal-input scaling, financial-year tag and invoice-number formatting                                                                                                                                                                                                                                     | API and all clients as needed                                    |
| `@pos/api-client` | Typed calls for implemented endpoints, response validation, HTTP errors and coordinated token refresh                                                                                                                                                                                                                                             | Mobile, web and desktop through platform storage/config adapters |
| `@pos/payments`   | Pure validated static UPI URI and actual QR SVG encoding, without provider access or payment execution                                                                                                                                                                                                                                            | API and clients that need offline QR generation                  |

Packages export source through their package names. Apps declare dependencies
with `workspace:*`; `pnpm install` links them to the same source. Never copy the
files into an app or import `apps/api` from a client. Web and desktop compose `@pos/ui` workspace views through platform-owned adapters;
see [the shared UI guide](desktop-shared-ui.md). Web and desktop have real auth
and module adapters; screens without live adapters may still use restricted
preview data. Check the specific adapter before claiming a flow is integrated.
Each app must be rebuilt/released to receive a shared change; shared source does
not update already shipped installations.

`@pos/contracts/local-storage.ts` (exported through `@pos/contracts`) defines
portable local record, validated pending-intent and storage IPC envelopes using
the existing module schemas. These are local persistence contracts, not new
HTTP upload/grant interfaces. Desktop SQLite migrations, payload encryption,
backup/restore and authorization wiring stay in `apps/desktop/src/main/storage`.
Mobile still owns its Expo SQLite adapter; outgoing synchronization and financial
projections remain separate from this foundation.

Desktop Online Orders use `@pos/contracts/online-orders-desktop.ts` for the IPC
bridge (cached reads, durable write attempts, conversion and number reservations);
the screens and `createLiveMerchantOrders` stay in `@pos/ui`, and desktop main owns
the encrypted cache, attempt and series-number storage.

Offline Staff (staff-v1) follows the same split: `@pos/contracts/staff.ts` owns the
Staff record/command schemas and `staff-workspace.ts` the IPC envelope;
`@pos/api-client/staff-rules.ts` owns the enrollment window, attendance date,
overtime resolution and linked-staff rules used by **both** the API Staff service
and the local planner (`workspace-local-staff.ts`); `createStaffWorkspaceClient`
gives clients the Staff API client shape over a local transport.

`@pos/contracts/offline-access.ts` owns signed grant/permission schemas, the
seven-day policy, clock progression and renderer access status. `@pos/api-client`
owns typed issuance with refresh-proof rebuilding, portable signature/scope
verification through an injected crypto adapter and connectivity fallback rules.
The API owns Ed25519 signing/current membership checks; desktop main owns pinned
native verification, OS-protected enrollment/clocks and scoped SQLite access.
Enrollment does not complete bootstrap or connect module screens to local data.

`@pos/contracts/workspace-download.ts` owns typed manifests/pages, dataset
invalidation dependencies and format/paging rules; financial source facts reuse
the existing transaction/history schemas. `@pos/api-client` owns typed capture/
page transport and resumable download coordination through injected async/sync
storage operations. Desktop supplies scoped SQLite staging, atomic publication
and main-process scheduling. The API supplies RLS-protected consistent captures
and live authorization; no server/native driver enters shared packages. See
[sync integration](sync.md). Mobile can reuse this coordinator when its adapter
is implemented; it was not wired into mobile in this change.

Financial-v1 contracts and immutable issued snapshots live in
`@pos/contracts/offline-financial.ts`. The shared client owns catalogue draft
resolution, invoice/return preparation and local financial command planning;
existing API preview/posting consumers use the same preparation helpers. All
pricing, tax, proration and money/quantity calculations remain in `@pos/domain`.
Desktop owns migration 6, registered-series allocation, protected issued history,
authorization, native IPC and transactional persistence. Server upload retains
live owner/device checks, revalidates ordinary transaction services and matches
the issued snapshot before committing. Financial grants/downloads are opt-in for
compatibility. See [the financial sync guide](sync.md#offline-financial-foundation-desktop-web-parity-phase-5).

## Required workflow for every AI change

Phase 6 local module coordination lives in `@pos/api-client/workspace-local*`
(exported through the package root). It projects confirmed records/facts with
durable local overlays and plans validated commands for the existing Party,
Inventory and Business Profile bridges. `@pos/contracts/workspace-local.ts`
defines the trusted adapter snapshot; renderer requests cannot submit one.
Local operation responses are encrypted with their intents for restart-safe
retry. Money/quantity aggregation and outstanding calculations use `@pos/domain`;
item tax-basis compatibility is shared by the API and local planner.
SQLite/IPC, grant checks, transaction boundaries and native change notifications
remain desktop-specific. Web continues using its current online adapters; mobile
can adopt the portable planner with its own transactional storage adapter.

Phase 7 recovery schemas live in `@pos/contracts/workspace-conflicts.ts`.
`@pos/api-client/workspace-conflicts.ts` supplies branch inspection, local states,
reference remapping and preview planning using the same module validators. It
never applies a decision or performs authorization. `@pos/ui` supplies reusable
review/value editors and record badges through an optional indicator provider;
web defaults render unchanged without that provider. Desktop owns live owner/
device/result verification, preview lifetime and data fingerprint, atomic
protected resolution audits, restore guards and secure IPC. Mobile can reuse
the schemas/planner with its own authorized transactional adapter; it is not wired
in this change. See [conflict recovery](sync.md#desktop-conflict-review-and-recovery).

DWP financial read operations and their native envelope are defined in
`@pos/contracts/financial-workspace.ts`. The shared client/projector in
`@pos/api-client` reuses transaction/ledger/report schemas and domain aggregation;
desktop supplies native scope/grant/bootstrap checks and existing SQLite facts.
The optional shared financial-source note leaves Web presentation unchanged.
Barcode preferences support optional account scoping for desktop, preserving
existing business-only Web callers. Shared `guardInvitationLinks` validates
invitation delivery configuration before issue/renewal in both apps. It prevents
a successful invitation write from being followed by a missing-origin render
failure; delivery capabilities remain private and never enter business sync.

1. Read root `AGENTS.md`, root `CLAUDE.md`, this guide, and applicable app/package
   instructions. Identify all consumers of the behavior being changed.
2. Search `packages/` for the schema, type, rule, catalog, formatter or client
   operation. Extend/reuse the existing export instead of adding a local copy.
3. When missing, put reusable code in the relevant shared package first. Infer
   transport types from schemas rather than maintaining separate interfaces.
   Use explicit package exports and `workspace:*` dependencies.
4. Update every existing consumer and its tests/docs in the same change. Remove
   superseded local implementations. Keep portable code free of app imports,
   secrets, database/native storage and runtime environment access.
5. Keep enforcement at the backend even when the client imports the same rule.
   A client validation result is never proof of identity, permission or tenant.
6. Run `pnpm check:shared`, `pnpm turbo run typecheck test`, affected builds, and
   database integration tests when server behavior is involved. Domain changes
   require its tests before and after. Review all consumers of a shared change.

Routine reuse/extraction and adding missing shared logic within an authorized
task are authorized by this standing policy. Do not ask again solely because
the file belongs to `packages/`. Preserve the agreed behavior and public contract.
Breaking contracts, new financial/security semantics or unrelated new dependencies
still require an explicit decision when outside the task's authorization. Shared
changes remain subject to the existing team/CODEOWNERS review policy.

## What stays in apps

API: Express wiring, JWT signing/verification, password hashing, provider secrets,
permission checks, database models/queries, transactions, RLS, mutation replay
storage and sync allocation. Client packages must never import these modules.

Clients: screen layout, native secure storage, local SQLite transactions, device
identity persistence, OS clock/calendar conversion, printing and filesystem access.
Adapters call shared code. For example, mobile chooses calendar components from
its clock, `@pos/domain` calculates the year tag/formats the number, and SQLite
still allocates the serial inside the device transaction. Storage migrations for
PostgreSQL and SQLite are different adapters, not duplicate transport contracts.

The mobile API adapter injects its public base URL and SecureStore functions into
`createApiClient`; the shared client reads no environment variables. Login and
business setup use its typed methods. Billing stays offline and uses local data.

## Examples

```ts
import { phoneSchema, patchBusinessSchema, businessRegistrationIssue } from "@pos/contracts";

phoneSchema.safeParse(phone);
const patch = patchBusinessSchema.parse(input);
const issue = businessRegistrationIssue({
  gstRegistered:
    patch.changes.gstRegistered === undefined
      ? savedProfile.gstRegistered
      : patch.changes.gstRegistered,
  gstin: patch.changes.gstin === undefined ? savedProfile.gstin : patch.changes.gstin,
});
```

The API still performs the registration check against saved state and checks
permissions itself. Forms call the same pure consistency function against their
complete form state. Server-only replay metadata schemas stay server-side.

```ts
import { createApiClient } from "@pos/api-client";

const client = createApiClient({ baseUrl, tokens: platformTokenStorage });
const { business } = await client.businesses.current();
await client.businesses.patch({ mutationId, baseVersion: business.version, changes });
```

The shared client validates request/response contracts, coordinates concurrent
401s through one refresh, and preserves credentials on temporary refresh failures.
Storage adapters own credential persistence; avoid sharing one client instance
between unrelated users (for example, across server rendering requests).

## Automated guardrails and limits

`pnpm check:shared` also runs in CI before affected builds. It rejects app-to-app
imports, shared packages importing app/server/native modules or reading `process`,
transport `*.schema.ts` files under apps, and app declarations that duplicate an
exported shared name. Server storage/environment schema files need explicit local
names and must contain only server concerns. Ordinary local UI state is allowed.

The checks catch structural mistakes, not all semantic duplication. Every AI
agent is still responsible for finding equivalent rules with different names,
choosing the right package, and keeping all consumers aligned. Passing CI does
not authorize changing financial calculations, public contracts or security policy.

Compose web and desktop screens from shared UI components. Use the pagination,
loading and form primitives documented in [packages/ui](../packages/ui/CLAUDE.md).
Keep API state and layout wrappers with the caller. The shared check flags direct
use of loading classes, common inline pagination patterns and raw web form
controls. Mobile uses reusable native spinners and text inputs.

## Existing web scaffold discovered during PR integration

New main-branch work contains `apps/web/src/utils/taxCalculator.ts`, a decimal
legacy calculator with different `SupplyType`/`InvoiceTotals` shapes, plus mock
UI roles and a browser invoice queue. This backend PR preserves that work; it
does not imply those paths satisfy the root architecture or real API contract.
The duplicate-name guard records only the two known legacy type collisions as
explicit warnings until the calculator is replaced by a tested @pos/domain
adapter. No new collisions in that file or other files are exempt. Replacing
financial semantics and wiring mock UI roles need a separate integration review.

## Shared environment tooling

The root .env/.env.example are the only app configuration files. Node-only
loading/filtering lives in scripts/environment.mjs and with-env.mjs, outside client
packages. Each app command uses that loader. Root WEB_API_URL/DESKTOP_API_URL/
MOBILE_API_URL become VITE_API_URL or EXPO_PUBLIC_API_URL for the selected client;
CLIENT_SENTRY_DSN and DESKTOP_UPDATE_FEED_URL are public too. API and provisioning
keys never enter client process environments or bundles. Docker injects explicit
service keys. Use injected platform storage with @pos/api-client as before.

## Invoice settings merge boundary

`InvoiceSettings` / `invoiceSettingsSchema` describe the persisted, versioned API
resource. `InvoiceDesignerSettings` / `invoiceDesignerSettingsSchema` describe
the existing local preview designer, with defaults from
`defaultInvoiceDesignerSettings`. Both contracts live in `@pos/contracts`; the
shared web/desktop UI continues to use the designer contract.

Preview document IDs (`sales`, `proforma`, `purchase`) and bank/UPI input policies
remain explicit preview exports (`PREVIEW_INVOICE_DOCUMENT_TYPES`,
`previewInvoiceDocumentTypeSchema`, `previewBankAccountNumberSchema`,
`previewUpiIdSchema`). They preserve existing drafts and are not API payloads.
Real save/load integration requires a reviewed mapping, storage migration where
needed, and decisions for designer controls the API does not support.

Use one static import declaration per module in a file. Combine runtime and
type imports with inline `type` modifiers. The CI shared-code check rejects
repeated import declarations in app, package, test, and script files.
