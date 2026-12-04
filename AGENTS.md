# POS project context for coding agents

## Workspace and scope

- The user designated `/Users/subhamkumar/Downloads/myApps/pos` as the repository
  for this project. Use this directory explicitly for all project commands.
- Keep project code, documentation, investigation reports, and other authored
  project files inside this repository. Do not write project files into
  `/Users/subhamkumar/Documents/ChatGPT/POS` or change global configuration unless
  the user separately requests it. Normal tool-managed caches are not project files.
- The team has three members. The user owns the backend primarily and the mobile
  app; the other developers own Windows desktop and web.
- The user explicitly assigned Business Settings UI and integration to teammates.
  Keep this chat focused on backend/common contracts; do not edit their settings
  screens as part of the next module without a new request.
- Business Settings media assets are placeholders for now. AWS S3 implementation
  is deferred by the user: do not add storage credentials, upload endpoints,
  buckets, presigned URLs or pretend placeholder media was uploaded.
- The user resumed Invoice Settings investigation on 2026-11-02 after reporting
  a premium myBillBook account. A fresh selected-business save/restore capture
  succeeded; findings are consolidated in `docs/invoice-settings.md`.
  This verifies the tested display-setting writes, not every plan/role/feature.
  Invoice Settings GET/PATCH, shared catalogs/contracts/client, mutation replay
  and atomic sync are implemented; see `docs/invoice-settings.md` and its retained field mappings. This is preference persistence, not completed
  invoice rendering/full bank ledger/AI/printing. Preserve the findings and their
  limitations; the UI automatically materialized qty/rate column defaults. Temporary
  analysis artifacts follow the cleanup policy below.
- Development authentication is phone + password, as explicitly chosen by the
  user on 2026-10-29. Production may later choose password or OTP; see
  `docs/auth-development.md` for the implemented contract and limitations.
- Extend the existing implementation module by module. Check what exists before
  scaffolding, replacing a stack, or describing a module as unimplemented.
- The user selected shared Neon for the backend database on 2026-11-03.
  `docs/neon-development.md` is the canonical setup guide. Default Compose starts
  migrations/API without a local DB. Preserve mobile offline SQLite. Keep pg and
  Drizzle, pooled runtime URLs and direct migration URLs. Never use the Neon owner
  role as the API: both migrations and startup reject superuser/BYPASSRLS roles.
  The user now requires one root .env and root .env.example for every app.
  scripts/environment.mjs + with-env.mjs supply explicit server/public projections.
  Never copy the root file into clients/images or recreate per-app env files.
  NEON_ADMIN_DATABASE_URL is provisioning-only. Use Neon --no-env-pull to avoid
  overwriting restricted runtime URLs. Setup migrates/removes old env files.
  Test destructive fixtures on disposable databases/branches, never shared
  production. Do not invite teammates without explicit recipient authorization.
- The single backlog for **every current and future module** is
  `docs/project-backlog.md`. Read it before module work; add a section for each
  new module and update its items before finishing. Record unfinished features,
  dependencies, deferred work, bugs and unverified reference behavior there.
  Keep stable IDs and statuses; do not create separate module TODO/backlog files.
- Current user direction (2026-11-03): implement Manage Users APIs now and defer
  detailed cross-module permissions. Fourteen shared-contract/client/OpenAPI
  operations are implemented; see docs/manage-users.md and USERS-01..13.
  Management reads/writes are current-owner only except own membership and
  matching-account invitation acceptance. Protected owner cannot be assigned,
  edited or revoked here. Role labels are stored but do not enforce detailed
  item/report/sync visibility yet. Preserve the user-requested deferral.
  Manual invitation capability delivery only; no SMS/email/CA reports or seat
  enforcement. Production enrollment remains the existing auth dependency.
  Online middleware resolves live membership/current role/session epoch;
  revocation prevents old access/refresh sessions from reviving after re-add.
  New tenant tables have FORCE RLS, immutable management audit and sanitized
  sync invalidations. Apply generated0007 and manual0003 before starting the API.
  Read research with REA is complete; reference successful writes/other-role
  enforcement remain unverified. Preserve the original user-supplied private HAR.
- REA is for investigating supplied myBillBook artifacts and runtime evidence.
  Use ordinary source tools for this repository. Distinguish observed reference-app
  behavior from inferred behavior and our proposed implementation.
- Parties reference investigation started on 2026-11-04. The user subsequently
  authorized implementation. The master-data API and migration 0008 are in the
  repository, with details in `docs/parties.md`. Findings and PART-01..15 are in the single backlog.
  One explicitly approved synthetic party, REA Parties Test 20261104, was created
  as Customer and edited to Supplier with zero balance and no real phone/email;
  it was deleted with explicit user approval on 2026-11-05; list count fell from 23 to 22. Do not modify existing parties or send reminders.
  The user-saved original Parties HAR is ignored/private; preserve it. REA verified
  selected read/create/update/report responses, not all settings/bank/category/
  lifecycle/import writes. Browser access was restored; follow-up UI checks verified a second shipping
  address, default switching,2Weeks→14Days, phone search and synthetic bank
  save/reload/mismatch. Category create/rename/assignment and custom-definition create/rename were
  subsequently approved and UI-tested. The renamed field displayed blank after
  reload; restoring the original name and fresh reload recovered the old value on
  2026-11-05. Use stable IDs for POS field labels; exact reference storage remains
  unverified. Test category
  and definition remain for cleanup. Chrome access was subsequently restored.
  Follow-up REA capture on 2026-11-05 verified separate party-bank update and pincode 200/400 contracts; temporary follow-up capture was deleted after consolidation. CSV/PDF samples and list/status/date checks are recorded in the backlog. The interrupted unsaved edit was cancelled by the user. Explicit input-ID rename/reopen/restore then succeeded, preserving gh. The synthetic category and REA Test Field definition remain; the test party was deleted. Empty bulk import and template columns were UI-tested. Later wire recording failed to retain requests; see backlog for exact limits and pending role/device/recipient fixtures. These newer requests are not in the original HAR. The web/desktop preview screens still require adapters to the implemented API.
  Preserve the backlog boundaries for accounting, import, messaging and parity.

## Investigation notes and cleanup

The user's standing instruction is to remove temporary analysis documents and
captures after their useful findings have been recorded. Apply this to every
future module and investigation, not just settings.

- Use ignored, task-specific scratch directories inside this repository for
  working notes, raw captures, intermediate screenshots, one-off scripts and logs.
  Never commit raw credentials, cookies, personal data or unredacted traffic.
- Before cleanup, move remaining work, decisions, verified facts, limitations and
  necessary provenance into `docs/project-backlog.md`. Keep finalized endpoint,
  request/response and integration documentation in the relevant API guide.
  Preserve useful conclusions; do not leave them only in disposable notes.
- Keep documentation small: one current API/integration guide per implemented
  module, practical setup guides and the single backlog. Update those rather than
  creating per-pass reports, duplicate coverage ledgers, status inventories or
  permanent REA/export manifests. Useful future reference facts belong in the
  module guide; unfinished work belongs in the backlog. The user explicitly
  requested removal of redundant documents on 2026-11-03.
- Before ending the task, delete the task's temporary notes/reports, raw captures,
  duplicate analysis documents, scratch scripts, intermediate screenshots and logs.
  Check that cleanup does not leave broken references. Do not keep an artifact
  merely because an AI produced it or it might be convenient later.
- Retain application code, tests, migrations, canonical API/user guides and explicit
  user deliverables. Retain original user-supplied material unless deletion was
  requested. When revisiting older investigation records, consolidate their useful
  findings before removing superseded analysis and update all references. Do not
  bulk-delete unrelated records or another team member's work.
- If temporary evidence is deleted, state that fact with any retained provenance;
  an Evidence ID or digest alone does not mean the original capture is still
  available or that an unverified behavior has been proved.

## Mandatory shared-first workflow for every AI agent

The user requires existing and new reusable logic to live in common packages.
Read `docs/shared-code.md` before implementation. Search `packages/` first; if the
rule/contract/helper is missing, add it there and import it into all relevant
consumers in the same change. Do not leave a copy inside an app or defer extraction
to another team member. Infer public types from shared schemas.

- `@pos/contracts`: portable validation, API request/response types, auth/profile/
  item/sync contracts, catalogs, roles and endpoint definitions.
- `@pos/domain`: integer calculations, exact input scaling and domain formatting.
- `@pos/api-client`: typed HTTP calls and refresh coordination; platform adapters
  inject public configuration and secure storage.
- `@pos/payments`: portable static UPI URI and QR encoding with shared input
  validation; no payment execution, provider/network access or ownership claims.
- App-specific database/security/native/UI implementations remain in apps. Never
  share secrets or server/native imports into browser/mobile code.
- Routine shared extraction/reuse within an authorized task is pre-authorized;
  do not ask again merely because it touches packages. Preserve behavior and
  respect team review; raise breaking public/financial/security changes beyond
  the authorized scope. Run `pnpm check:shared` and affected consumer checks.

## Mandatory UI component composition

Build screens by composing components. Compose larger components from smaller
ones when a control, layout region or loading state appears in more than one
place. Search the shared UI first. Put reusable DOM components in `@pos/ui` for
web and desktop and keep React Native components in mobile's shared `components`
directory. A plain layout wrapper or one-off text can stay in its parent.

Use `FormInput`, `FormSelect`, `FormTextarea` and `FilePicker` for native web
and desktop form controls. Use `NativeTextInput` in React Native. Native HTML
form elements belong inside the shared primitives. Keep common styling and
interaction in the component and shared theme. Compose field labels and errors
where needed. File pickers handle selection and the caller owns validation,
previews and storage. `pnpm check:shared` enforces the control boundary.

Use the shared pagination, spinner and skeleton components. Screen components
own data fetching, paging state, navigation and business behavior. Pass display
options and callbacks to shared components. Preserve the existing visual layout,
keyboard behavior, accessible status labels and responsive behavior when
extracting a component. See `packages/ui/CLAUDE.md` for the component contracts.

Use the shared header, title, tabs, back action, form, table, buttons and filter
sections on matching web and desktop surfaces, including previews and dialogs.
When creating or extending a shared pattern, migrate its existing matching
callers in the same change. Keep view-specific labels, CSS and callbacks in the
consumer. Run `pnpm check:shared` to catch native markup that bypasses the
shared primitives.

## Mandatory API documentation

Every new or changed API endpoint must include documentation in the same change.
Update the generated Swagger/OpenAPI contract using the shared Zod schemas and
route registrations in `apps/api/src/http/openapi.ts`. Use summaries,
descriptions, and examples that the frontend team can read in Swagger UI. If an
API is outside the generated spec, update its project API docs in `docs/`.

- Document the HTTP method and path, what the endpoint does, when to call it,
  required permissions, and what changes on success.
- Explain every API-defined request and response field, including nested and
  error fields, path and query parameters, and headers. Where applicable, cover
  allowed values and what each means, units, validation, whether a field is
  required or nullable, and what happens when it is omitted. Say whether the
  frontend sends the value or the backend calculates or supplies it.
- For multi-step flows, explain the prerequisites, which endpoints to call in
  order, and which values to carry from one response to the next request.
- Include complete request and response examples for the main flow and for
  supported cases that behave differently. Explain the relevant status and error
  codes, what triggers them, and what the client can do next.

Use plain language and define business terms a new teammate may not know.
Before marking the change complete, verify that the generated spec or API docs
and examples match the route, validation rules, and actual responses.

## Existing repository instructions

Read root `CLAUDE.md` and the relevant app/package `CLAUDE.md` before changes.
Follow their conventions and shared-contract decision boundaries. In particular:

- Express 5, Drizzle, and PostgreSQL are the existing backend stack.
- Use `@pos/domain` for shared money/tax calculations; preserve integer paise,
  scaled integer quantities, and basis-point rates.
- Preserve tenant isolation, append-only transactions, and same-transaction sync
  logging. Treat invoice numbering, sync, ledger, shared packages, schemas, and API
  contracts as team decisions under the existing instructions; routine shared
  reuse/extraction follows the standing authorization above.
- Mobile billing is offline first, with SQLite serving the UI. Web's documented
  scope is back-office with offline reading only.
- Do not commit or push unless requested. Preserve other developers' work.

## GitHub pull request descriptions

When an agent opens a GitHub pull request or pushes changes to a branch with
an open pull request, update the GitHub PR description in the same task.
Check the full PR diff against its base branch so the description covers all
changes in the PR, including earlier commits and any work removed by the
latest push. Keep the author's existing notes, issue links and decisions.

Use these sections when relevant:

- **What changed** — Describe the user-visible and API behavior, the reason
  for the change, and any compatibility decisions.
- **Verification** — List the checks actually run and their results. Call out
  important checks that failed or remain unverified.
- **Migration and rollout** — List migration IDs, deployment steps and the
  environment where a migration was verified or applied.
- **Follow-ups** — Link any remaining work to the backlog or an existing issue.

After updating the PR, verify the description on GitHub and include the PR
link in the handoff. For a direct push to `main`, summarize the change with
the commit link in the handoff. Create a PR only when the task calls for one.

## Source review snapshot — 2026-10-29

This is an orientation snapshot, not a production-readiness assessment. Recheck
source as work changes; older README sections contradict newer code.

- `apps/api`: Express app, Drizzle/PostgreSQL schemas and migrations, tenant
  transaction wrapper, per-business sync counters, and manual RLS/append-only SQL.
- `apps/api/src/modules/auth`: phone/password development signup and sign-in,
  explicitly selected OTP, JWTs, committed security-failure handling, serialized
  refresh rotation/reuse/logout, business switching/creation, and device registration. HTTP middleware verifies JWTs; authentication is no longer merely
  the header-trusting stub described in some README sections. Production SMS
  delivery is still unimplemented.
- `apps/api/src/modules/items`: list/create/update/soft-delete routes and service,
  optimistic version checks on update, and sync-log writes.
- `apps/api/src/modules/businesses`: selected profile GET/PATCH, account-accessible
  catalogs, owner writes, actor-bound mutation replay, version checks and atomic
  business sync events. See `docs/business-profile.md` for the contract/backfill.
- `apps/api/src/modules/sync`: cursor-based pull exists; push is explicitly absent.
- `apps/api/src/modules/invoice-settings`: tenant GET/PATCH with logical version-0
  defaults, owner writes, actor-bound replay, full settings sync events and FORCE
  RLS. Bank/QR selectors now validate active tenant-owned accounts; signature
  assets remain null and rendering/media/AI capabilities stay disabled.
- `apps/api/src/modules/bank-accounts`: metadata CRUD, archive/restore, optional
  immutable signed opening entries, owner writes, replay and atomic sync. Local
  UPI QR generation is unverified payment identity, not bank verification or a
  payment provider. See `docs/bank-accounts.md` for restrictions and evidence gaps.
- `apps/api/src/http/openapi.ts`: generated OpenAPI and development Swagger UI.
- `apps/mobile`: Expo SDK 57 / React Native, SQLite migrations, SecureStore tokens,
  login screen, API refresh/retry client, and QuickBill calculation demo. Expo is
  already selected despite an older undecided note in `apps/mobile/CLAUDE.md`.
- Local mobile tables include items, parties, invoices/lines, stock movements,
  outbox, sync state, and invoice series. Table presence is not a completed module.
- QuickBill demonstrates shared calculations; it is not a complete invoice-saving,
  printing, or synchronization workflow. The mobile sync loop is still absent.
- `packages/domain`: shared money/GST calculations, exact decimal input scaling,
  financial-year tags and invoice formatting, with tests.
- `packages/contracts`: shared schemas/validators/types/catalogs/paths used directly
  by API and mobile. API OpenAPI imports these schemas.
- `packages/api-client`: typed portable client used by mobile; configured with
  platform storage/URL adapters and tested against the API.
- `apps/web`, `apps/desktop`, and `packages/ui` were added on main by teammates
  after the initial backend review and incorporated while preparing this PR.
  Workspace/settings/party/report views now live in @pos/ui with app-owned route
  wrappers and WorkspaceUIProvider adapters (docs/desktop-shared-ui.md). Defaults
  still use preview data/shared mock auth; they are not yet connected
  to the new auth/profile API. Web's legacy decimal tax helper and offline invoice
  queue conflict with root target rules and need a separate integration decision.
  Preserve teammate work; do not silently map mock UI roles to API permissions.

## Verification

Local development orchestration lives in root `compose.yaml`,
`docker/Dockerfile.dev`, and `scripts/dev.mjs`; see `docs/docker-development.md`.
Use selectable root `dev:*` commands rather than starting every app. Native
mobile builds/emulators and Electron run on the host; Metro can optionally run
in Docker. Never mount/inject API secrets into client services or share host
`node_modules` with Linux containers. Root setup preserves data volumes and
applies generated/manual migrations using a non-superuser, non-bypass-RLS role.

Use the existing repository checks: `pnpm turbo run typecheck test`. For changes
in shared calculations, also follow `packages/domain/CLAUDE.md` test requirements.
Database integration tests require an explicitly configured test database and
manual SQL; skipped database tests do not verify deployed tenant isolation.

## Current verification

Auth now has a Docker-based disposable PostgreSQL integration suite using a
non-superuser, non-bypass-RLS role. `pnpm --filter api test:integration` applies
all generated migrations and sorted manual SQL files to an isolated database,
runs auth/onboarding/refresh/OTP and tenant tests, and removes its container.
Ordinary tests skip database cases unless explicitly configured. Migrations through
0007 and all three manual security migrations are applied to the requested Neon
production branch. Other databases must still be checked separately. All 87 auth,
profile, invoice, bank, Manage Users and tenant integration tests passed with zero
skips on disposable local PostgreSQL and an isolated Neon verification clone on
2026-11-03. The clone was deleted after verification. Shared Neon checks pass with
TLS, restricted pos_app and sixteen FORCE-RLS tables. All eighteen Turbo checks,
shared boundaries and all four builds pass. See docs/manage-users.md.

Parties migration 0008 passed a disposable upgrade from 0007 using the normal
migration runner. Legacy contact fields and IDs were preserved and the upgraded
version column accepted values beyond smallint. The final API database suite
passed 95 tests with zero skips. All 22 workspace typecheck, test and build
tasks passed. Migration 0008 was applied to shared Neon on 2026-11-05 after
verification on a temporary clone. Shared checks passed with TLS, restricted
`pos_app`, and 18 FORCE-RLS tables. Two pre-existing journal entries absent from
the repository were preserved.

## Transactions implementation — 2026-11-08

The user authorized Transactions and running balances. See docs/transactions.md
and TXN-01..09 in the single backlog. Owner posting now covers sales, purchases,
initial split payments, standalone Payment In/Out, advance allocations, linked
partial returns and append-only cancellations. Financial reads provide history,
as-of party balance and paged running statements. Original opening facts count
once, with one-time addition allowed only before accounting history. Preserve
registered-device numbering and original snapshots. Migrations 0011–0013 were tested on disposable PostgreSQL and applied to shared
Neon, with 21 FORCE-RLS tables and authenticated financial read smoke checks. Legacy
invoice issue dates remain unknown. All 109 database tests passed with zero skips,
the normal migration runner passed twice, and 22 workspace checks/builds passed.
Outstanding and ageing cover posted invoices. Sales credit enforcement uses the
current signed balance under the business lock. Granular permissions, payment
discounts, opening corrections/settlements, general-ledger/bank reconciliation
and client offline adapters remain separate. No successful myBillBook financial write contract was newly
verified in this implementation pass. Do not claim full reference parity.
