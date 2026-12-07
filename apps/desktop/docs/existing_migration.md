# Existing desktop workflows — offline migration

Agreed on 6 December 2026. Implementation tasks are open.

This checklist covers the workflows already connected to the desktop API and
the backend synchronization needed to support them offline. Work through the
phases in order. A module is complete when its local reads, writes, background
sync, conflict recovery and packaged Windows acceptance have passed.

The [project backlog](../../../docs/project-backlog.md#desktop-offline-migration)
holds cross-module dependencies and deferred work. This user-requested document
holds the desktop migration tasks. Keep the OFF IDs stable and record completion
dates, checks and evidence beside each completed task.

## Confirmed decisions

| Topic | Agreed behavior |
| --- | --- |
| Initial coverage | Offline reads and writes for connected Parties, Items/Inventory, Godowns and Business Settings operations. |
| Seven-day window | Allow writes for seven days from server-issued authorization. At expiry, pause new writes and retain local reading and recovery. |
| Pending data | Preserve unsynced records beyond seven days until accepted or explicitly resolved. Seven days describes authorization duration. |
| Local access | Resume the enrolled POS account under the same Windows user while offline authorization remains valid. |
| Credentials | Keep credentials in existing OS-protected storage and database access behind Electron IPC. |
| Conflicts | Preserve the local operation for authorized review and pause uploads that depend on it. |
| Background sync | Run while the application is open; resume on the next launch. |
| Backend work | Include the sync and authorization API changes required by these existing desktop workflows. |

Initial authentication, registration, business creation and first-time business
enrollment require an online connection. An already enrolled business can reopen
offline when its local setup is complete and access is permitted.

Sales, purchases, invoice numbering and printing, Staff, Online Orders and other
future desktop integrations follow this migration. Account Settings, Manage
Users, Tally Export, dashboard previews and placeholder report screens enter
their own integration work when connected. Existing controls and supported
actions define each included module's scope.

## Current foundation and target flow

Desktop currently calls the API through the main-process session controller and
the Party and Inventory bridges. Business Settings uses its connected profile
adapter. SQLite repositories, durable desktop outbox processing and offline
unlock still need implementation. The API has cursor-based sync pull and module
mutation replay. Complete bootstrap and push workflows remain required.

The target flow is desktop screen → local repository → SQLite. A background
worker exchanges pending commands and server changes through the POS API to
Neon. Both online and offline saves use the local transaction path.

Keep portable contracts in `@pos/contracts`, calculations in `@pos/domain`, and
HTTP transport in `@pos/api-client`. Put reusable synchronization coordination
in a shared package usable by mobile. Keep Windows storage, database drivers,
OS-protected credentials and Electron IPC in the desktop platform layer. Reuse
the existing shared screens and backend module services.

Stock and Party balances derive from supported historical facts. Retain enough
history or a reviewed baseline to calculate them accurately. A recent page of
API results cannot establish the complete local balance.

## Phase 1 — Map the existing workflows

- [ ] **OFF-001** Inventory every reachable desktop read and write, including item pricing, tracking, categories, Item Settings, Party bank metadata and opening entries.
- [ ] **OFF-002** Map each operation to its existing shared contract, API, required local records, permissions and command dependencies.
- [ ] **OFF-003** Identify missing history, incomplete sync events, invalidation-only events and server validations needed by each included operation.
- [ ] **OFF-004** Record phase acceptance criteria and link the affected CLIENT-02, DAUTH-02, RECOVERY-01/02, PART-16, Items INV-09 and NEON-04 work in the project backlog.

Exit when every included UI action has a documented local read or write path
and the required backend dependencies have been identified.

## Phase 2 — Add persistent desktop storage

- [ ] **OFF-005** Add the desktop SQLite driver and versioned local migrations, with transactions, foreign keys, WAL journaling and an explicit durable-save configuration.
- [ ] **OFF-006** Store databases in a persistent application-owned Windows data directory and isolate records and queues by API environment, business and authorized account access.
- [ ] **OFF-007** Add local tables for supported master data, historical stock/ledger facts, pending commands, sync cursors, offline grants and conflicts.
- [ ] **OFF-008** Expose validated repository operations through Electron IPC and keep database connections and credentials in the trusted desktop process.
- [ ] **OFF-009** Verify native SQLite builds, packaging and upgrades on Windows, including the existing `npmRebuild: false` configuration.
- [ ] **OFF-010** Add database-aware backup, restore and recovery export for pending work, including storage-full and failed-migration handling.

Exit when a committed local change survives application restart and Windows
restart, and database migration failures preserve the recoverable original data.

## Phase 3 — Implement enrollment and offline access

- [ ] **OFF-011** Register persistent device identity during online enrollment and associate it with the local business workspace.
- [ ] **OFF-012** Add a server-signed seven-day offline grant bound to account, business, device, permitted operations and policy version; verify it locally.
- [ ] **OFF-013** Restore the enrolled POS account under the same Windows user and authorize permitted local actions through the local grant.
- [ ] **OFF-014** Handle grant expiry, restart and clock rollback; pause new writes at expiry and require successful online authorization before enabling them again.
- [ ] **OFF-015** Handle logout, account/business switching and revoked access while preserving pending work and keeping it accessible only through authorized recovery.

Exit when restarting without internet restores an enrolled workspace, the
seven-day boundary is enforced, and pending work remains protected and intact.

## Phase 4 — Build bootstrap and incremental downloads

- [ ] **OFF-016** Add a consistent paginated bootstrap tied to a server cursor and schema version, with resumable download and an explicit completion marker.
- [ ] **OFF-017** Download the master data and historical facts needed by the included workflows, including dependencies older than seven days.
- [ ] **OFF-018** Extend sync payloads, authorization and deletion markers for all included entities; resolve private metadata and invalidation events through authorized synchronization paths.
- [ ] **OFF-019** Apply each downloaded batch and its cursor in one local transaction; retain retry position when a batch fails.
- [ ] **OFF-020** Recover interrupted bootstrap, incompatible schema versions and expired cursors while preserving unsent local commands.
- [ ] **OFF-021** Apply server changes without erasing pending local edits and retain enough provenance to identify conflicting versions.

Exit when a fresh workspace can finish bootstrap, reopen offline and catch up
after interrupted downloads with complete, correctly scoped local records.

## Phase 5 — Add durable outgoing synchronization

- [ ] **OFF-022** Commit every local change and its exact outgoing command atomically, including stable record IDs, mutation IDs and required base versions.
- [ ] **OFF-023** Add shared command coordination with one active queue worker per scope, dependency ordering, bounded batches and retry backoff.
- [ ] **OFF-024** Add backend command upload and result lookup using existing module services, actor-bound replay and current authorization rules.
- [ ] **OFF-025** Retain replay results across the seven-day offline window and delayed recovery; distinguish transient failures, conflicts, rejected commands and commands already applied.
- [ ] **OFF-026** Reconcile acknowledgements and server echoes without counting local stock or ledger effects twice; commit queue progress and local reconciliation together.
- [ ] **OFF-027** Show pending, synchronized, failed and conflicting states, with recovery actions; start sync on launch and reconnection and resume after the next launch.

Bootstrap, grant, command upload and result lookup interfaces are proposed until
implemented. Document new or changed endpoints in generated OpenAPI and the
relevant API guides, including fields, examples, permissions and recovery errors.

Exit when a lost server response can be retried with the original command and
returns one result without repeating its business effects.

## Phase 6 — Migrate the connected modules

- [ ] **OFF-028** Move Parties listing, search, global summaries, profiles, categories, custom definitions/values and shipping addresses to local repositories.
- [ ] **OFF-029** Migrate supported Party changes, archive/restore and private bank metadata while preserving access restrictions and independent save/retry behavior.
- [ ] **OFF-030** Preserve one-time Party opening restrictions and derive supported balances from complete facts; flag stale server eligibility for review on synchronization.
- [ ] **OFF-031** Move Items catalogue/search, categories, pricing, tracking and Item Settings reads and supported writes to local repositories.
- [ ] **OFF-032** Move Godowns, balances, history, stock openings, adjustments, supported batch/serial actions and transfers to local repositories, preserving each command's atomic business effects.
- [ ] **OFF-033** Move selected-business profile/catalogue reads and supported profile edits to local repositories, including visible business identity updates.
- [ ] **OFF-034** Verify each migrated online/offline flow preserves the shared screen, validation, current permission restrictions and navigation, with immediate local save and background upload.

Exit when every supported action mapped in Phase 1 operates through local
repositories and its success, retry and conflict paths have passed acceptance.

## Phase 7 — Resolve conflicts and recover safely

- [ ] **OFF-035** Handle stale versions, duplicate identifiers, archived dependencies, shared stock changes and invalidated opening-entry eligibility.
- [ ] **OFF-036** Preserve rejected commands and pause only their dependent uploads; allow unrelated eligible work to continue.
- [ ] **OFF-037** Distinguish pending/conflicting local effects from server-confirmed facts in local views and recovery tools.
- [ ] **OFF-038** Provide authorized refresh, reviewed resubmission and explicit resolution while preserving the original command and immutable financial history.
- [ ] **OFF-039** Verify business switching, database restore, device recovery and application upgrades preserve queue ownership, replay identity and local records.

Exit when an authorized user can inspect and resolve a conflict with its local
record and dependencies intact, and synchronization resumes correctly.

## Phase 8 — Verify and release

- [ ] **OFF-040** Test seven-day offline reads/writes, grant expiry, clock changes, restart, reconnection and complete upload recovery.
- [ ] **OFF-041** Test crashes during local save, disk-full errors, lost responses, interrupted downloads, expired cursors and bootstrap recovery with pending work.
- [ ] **OFF-042** Test concurrent devices, cross-business/account isolation, access revocation and conflict/dependency resolution.
- [ ] **OFF-043** Run `pnpm check:shared`, `pnpm turbo run typecheck test`, affected builds and disposable-database integration tests; record failures and skipped verification accurately.
- [ ] **OFF-044** Verify clean installation, local schema upgrades, native SQLite loading and end-to-end offline/sync workflows in the packaged Windows application.
- [ ] **OFF-045** Verify API documentation against implemented contracts, consolidate completion evidence and deferred dependencies in the project backlog, and remove task-generated temporary artifacts.

Exit when the included modules pass packaged Windows acceptance with the
agreed offline duration and recovery behavior. Check tasks off only after their
scoped implementation and required verification are complete.

## Related guides

- [Shared-code responsibilities](../../../docs/shared-code.md)
- [Desktop integration](../../../docs/desktop-shared-ui.md)
- [Authentication and desktop sessions](../../../docs/auth-development.md#desktop-integration)
- [Parties API](../../../docs/parties.md)
- [Inventory and godown API](../../../docs/inventory.md)
- [Business profile API](../../../docs/business-profile.md)
