# Manage Users — API contract and reference evidence

Updated **2026-11-03, Asia/Kolkata**. The user authorized the backend module with
**granular cross-module permissions deferred**. The fourteen operations below
are implemented in the API, shared contracts, typed client and generated OpenAPI.
Teammate screens remain unchanged. The reference findings later in this guide
are evidence, not a claim of identical myBillBook behavior.

The single remaining-work ledger is [the project backlog](project-backlog.md#manage-users--investigation-and-implementation-backlog).

## Implemented POS API

All endpoints require bearer authentication and send `Cache-Control: no-store`.
User-management reads and writes are **current-owner only**, except reading your
own membership and accepting your own invitation. This deliberately conservative
interim policy is separate from myBillBook's observed `show_all_users` permission.
Business identity comes from the access JWT. Acceptance instead scopes its
transaction from a verified, signed invitation capability, never a raw tenant ID.

| Method | Path                                             | Result                                                                 |
| ------ | ------------------------------------------------ | ---------------------------------------------------------------------- |
| GET    | /businesses/current/users                        | `{ members, totalCount, page, pageSize }`                              |
| GET    | /businesses/current/users/{id}                   | `{ member }`, including revoked state                                  |
| GET    | /businesses/current/user-membership              | Your own `{ member }`; any active member                               |
| GET    | /businesses/current/user-roles                   | `{ roles, permissionEnforcement }`                                     |
| GET    | /businesses/current/user-management-summary      | Active member/pending invitation counts, seats and capabilities        |
| POST   | /businesses/current/user-invitations             | 201 `{ invitation, delivery: { mode: "manual", token } }`              |
| GET    | /businesses/current/user-invitations             | `{ invitations, totalCount, page, pageSize }`; no tokens               |
| POST   | /businesses/current/user-invitations/{id}/resend | `{ invitation, delivery }`; rotates token and renews seven-day expiry  |
| POST   | /businesses/current/user-invitations/{id}/cancel | `{ invitation }`; cancels pending or expired invitation                |
| POST   | /account/user-invitations/{id}/accept            | `{ invitation, member }`; authenticated invitee plus signed capability |
| PATCH  | /businesses/current/users/{id}                   | `{ member }`; business-local metadata/assigned role                    |
| POST   | /businesses/current/users/{id}/revoke            | `{ member }`; soft revocation and online business-session invalidation |
| GET    | /businesses/current/user-activities              | `{ activities, totalCount, page, pageSize }`                           |
| GET    | /businesses/current/user-activities/stats        | `{ totalCount }` with the same filters as the list                     |

## Frontend integration with the existing UI

Both Web entry points, `/app/manage-users` and `/app/settings/users`, now use the
live Manage Users API through a validated selected-business session. The Web
route injects transport into the common view in `@pos/ui`. Owners see one
directory with membership and invitation statuses, a Manage User detail view,
and management activity. Other members see their own membership.
The shared UI retains a preview mode for consumers without a live adapter.
See [ManageUsers.tsx](../packages/ui/src/workspace/settings/ManageUsers.tsx),
[AddUserDialog.tsx](../packages/ui/src/workspace/settings/AddUserDialog.tsx),
[UserActivities.tsx](../packages/ui/src/workspace/settings/UserActivities.tsx), and the
[display-only role reference](../packages/ui/src/referenceUserRoles.ts).

Use the `manage-users` group in local [Swagger UI](http://localhost:3000/docs).
The raw specification is [openapi.json](http://localhost:3000/openapi.json).
Backend must be running on that teammate's machine (`pnpm dev:backend`). Swagger
is intentionally unavailable in production. A route audit on2026-11-03 matched
**all43 application operations** (auth/account/business/invoice/bank/items/sync/
health/Manage Users) to OpenAPI, with no missing or extra operations;14 belong to
Manage Users. Documentation endpoints themselves are excluded from that count.
Other module payloads remain in [Business Profile](business-profile.md),
[Invoice Settings](invoice-settings.md), [Bank accounts](bank-accounts.md) and
[Authentication](auth-development.md).

### Existing control to API mapping

All tenant paths below start with `/businesses/current`.

| Existing UI/control                  | API or typed client                                             | Integration behavior                                                                                                                                                                                                                                                        |
| ------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Screen load and Number of Users card | `manageUsers.self()`, `roles()`, `summary()`, `list()`          | The card counts active members and pending invitations. The unified user list loads pages from the member and invitation endpoints as available. |
| User table                           | GET `/users`                                                    | The signed-in owner appears as You with the Owner role and no status or row actions. Other members show the server name, phone, role and membership status. Staff rows link to Staff Attendance. |
| Search input                         | `list({ search, page: 1 })`                                     | Debounce and reset page; server search matches name/phone. Existing preview also searches role/status text: use explicit role/status filters for those, or adjust the placeholder. Do not claim free-text role search is supported.                                         |
| User Name sort                       | `list({ sortBy: "name", sortOrder: "asc" or "desc", page: 1 })` | Membership ordering runs on the server. Web sorts the combined loaded results by name. Invitation reads have their own server order and independent pagination. |
| Add New User → Save                  | POST `/user-invitations`, `manageUsers.invite(input)`           | Name → displayName; normalize/validate phone as E.164; role → catalog ID. Generate UUIDv7 id, membershipId and mutationId. Keep the returned invitation pending; no Joined user or sent-message success toast yet.                                                          |
| Pending invitations                  | GET `/user-invitations`, `invitations({ status: "pending" })`   | Render Pending rows in the same list as Joined members. The user status filter also opens expired, cancelled and accepted invitation records. Invitation search and role filters apply to loaded results, with Load more available for additional pages. |
| Open Manage User                     | `manageUsers.get(memberId)` or an invitation page                | A selected row opens a detail page with directory search, role, status and authorized actions. Invitation links retain the source page/status for an exact-ID lookup after refresh. Reopen from the list if the invitation moves to a different page or status. |
| Resend / Cancel                      | POST `/user-invitations/{id}/resend` or `/cancel`               | Send invitation.id, invitation.version as baseVersion and a new mutationId. Resend returns a new manual token; cancellation returns no token. Refetch invitation list, summary and activities.                                                                              |
| Add Your CA                          | Same invite API, fixed role `accountant`                        | Opens Add User with Name, Mobile Number, a CA-only role picker, optional Email ID and the selected Business. Save sends the validated email or null and generates a manual share link. |
| Edit User → Save (joined member)     | PATCH `/users/{id}`, `manageUsers.patch(id, input)`             | Name and mobile are locked. Submit only `changes.role` with `member.version` as `baseVersion`. Skip an unchanged save. The API also supports business-local displayName/email. |
| Edit User (pending or expired invite) | Existing invitation record                                   | The table and detail view open the shared Edit User dialog with the current name, mobile and role. Role and Save are disabled until there is an active membership. There is no invitation update endpoint. |
| Delete User → confirmation           | POST `/users/{id}/revoke`, `manageUsers.revoke(id, input)`      | Use membership id/version. Hide owner actions. On success remove from active list/refetch; this revokes business access and preserves global identity/history. No global-user DELETE API is needed.                                                                         |
| Business field in Add User           | Existing selected-business profile/token                        | Keep the selector locked to the selected business. Never send businessId in the invitation body. Switch businesses through auth first if needed.                                                                                                                            |
| Role options/help                    | GET `/user-roles` and shared `USER_ROLE_CATALOG`                | Option value must be role.id and only assignable=true may be selected. The preview's Admin choice cannot be submitted. The static permissions dialog is reference information; it is not an enforced POS permission matrix.                                                 |

Web groups Search, Role and Status with `WorkspaceFilterSection`. Manage User
uses the same shared directory, search and detail-card components as the Parties
and Inventory detail views. The feature owns invitation actions and URLs.
| Activities Performed card            | GET `/user-activities/stats`, `activityStats(filters)`          | Pass the date bounds used for the card. Supply only dates for a date-wide card, or include actor/action for a filtered count. Replace the preview activities.length with the server count.                                                                                  |
| Activity rows                        | GET `/user-activities`, `activities(filters)`                   | Time → createdAt; actor → actorName/actorUserId and historical actorRole; details → action/targetName/targetType/targetId/previousRole/role. Use targetType for navigation; never route every event to audit-voucher.                                                       |
| Activity user filter                 | `activities({ actorUserId })` and matching stats if desired     | Use member.userId, not membership.id. All Users omits the filter. Include revoked members when constructing historical-actor choices; deleted actors may still appear in event snapshots.                                                                                   |
| Activity date selector              | `from` inclusive / `to` exclusive RFC3339 timestamps            | The count and table share the selected Asia/Kolkata calendar dates. The end timestamp is midnight after the final date. Custom Date Range validates both dates and applies on OK. All Time omits both bounds. |

### Required adapter details

The shared view accepts a scoped `ManageUsersIntegration`. Web uses its
existing session controller and read batch, with member, role, summary,
invitation and activity queries scoped to the verified user and business.
The wrapper supplies the selected business name and the Web invitation URL.
Manage Users writes use the shared `useUIAction` guard and the existing
mutation ID and record version. A failed save keeps the dialog open. Repeat a
network-failed submission from the same unchanged draft to replay the command.
Use [the shared UI integration guide](desktop-shared-ui.md) for platform details.

Current preview labels differ from the shared API IDs:

| Preview label/value                                  | API role ID     | Handling                                                      |
| ---------------------------------------------------- | --------------- | ------------------------------------------------------------- |
| Admin                                                | owner           | Display existing owner only; exclude from assignable options. |
| Partner                                              | partner         | Assignable.                                                   |
| Salesman (With edit access)                          | salesman_edit   | Assignable; detailed access rules deferred.                   |
| Salesman (Without edit access)                       | salesman_view   | Assignable; detailed access rules deferred.                   |
| Delivery Boy                                         | delivery        | Assignable.                                                   |
| Stock Manager                                        | stock_manager   | Assignable.                                                   |
| Accountant / Advocate; current mock value Accountant | accountant      | Use for Add Your CA.                                          |
| Manager / Staff, if present in existing data         | manager / staff | Preserve the legacy role; do not silently remap.              |

This table explains migration from preview data. Actual dropdowns should store
the API ID and obtain labels/options from the shared catalog, rather than adding
a second executable label→role mapping inside an app. Shared
`normalizeLoginPhone()` plus `phoneSchema` validates the login/invitation identity;
`contactPhoneSchema` used by the preview dialog accepts a broader format and is
not the invitation schema.

### Gaps after wiring the available APIs

1. **Invitation handoff.** Web shows pending invitations in the user directory.
   The owner copies the link from the create or renew result and shares it
   directly. SMS, WhatsApp and email delivery remain separate work. The Pending
   status reflects the API's state before acceptance.
2. **Financial activity.** Web shows management events with actor, event type
   and date filters. The transaction filter choices remain visible and explain
   that their data is unavailable. Search and ascending order operate on the
   current activity page. Server-wide search and ascending order need API support.
3. **Role permissions and ownership.** The role picker can use the existing
   catalog. The detailed permission matrix and Partner access checkbox are
   reference displays. Cross-module restrictions and per-user overrides are
   deferred. Adding another owner or transferring ownership would need a
   separate flow if requested.
4. **CA report delivery.** CA Reports Sharing shows the settings and CA details
   controls in read-only mode, and its Add Your CA shortcut opens the real
   invitation form for owners. Automatic report sharing still needs report
   scope, consent, scheduling and delivery. The API reports
   `caReportDelivery: false`.
5. **Seat limits.** The summary can populate the user count. It reports
   `seats.enforced: false` and `limit: null`. Any seat cap or upgrade gate needs
   a subscription policy and backend enforcement if it becomes a requirement.
6. **Staff detail controls.** The Manage User view links active Staff members
   to Staff Attendance. Get Staff App link, geo-tracking, order-taking and
   collections remain visible as unavailable controls. These controls require
   Staff App permission, link and collection workflow contracts.

### Save, retry and refresh behavior

Before edit/revoke use the version from the member row or `get(id)`; invitations
have their own IDs/versions. Never substitute userId for membershipId. A network
retry must keep the exact mutationId and body. A new user action uses a fresh ID.
On409 show a conflict, refetch the current record and let the user reconcile;
do not blindly retry with an incremented version. On validation errors keep the
form open. On403 membership_revoked clear the selected-business view/cache and
return to account/business selection; on ordinary forbidden do not claim sign-in
expired. The shared client coordinates refresh on401.

After successful member mutations invalidate member list/detail/self, summary
and activities/stats queries. After invitation create/resend/cancel invalidate
invitations/summary/activities. On business switch clear or isolate **all** these
queries by the verified business ID. Use loading/error/empty states, retain the
current dialog on failure and show success only after the API succeeds.

Example using an already configured shared client (UUIDv7 comes from the app's
established UUID generator):

```ts
const { member: currentMembership } = await client.manageUsers.self();
if (currentMembership.role !== "owner") {
  throw new Error("Current owner access is required for this screen");
}
const [roles, summary, firstPage, pending] = await Promise.all([
  client.manageUsers.roles(),
  client.manageUsers.summary(),
  client.manageUsers.list({ page: 1, pageSize: 25 }),
  client.manageUsers.invitations(),
]);
const assignableRoles = roles.roles.filter((role) => role.assignable);

const result = await client.manageUsers.invite({
  id: uuidv7(),
  membershipId: uuidv7(),
  mutationId: uuidv7(),
  displayName: form.name.trim(),
  phone: phoneSchema.parse(normalizeLoginPhone(form.phone)),
  role: assignableRoleSchema.parse(form.roleId),
});
// Persist this request's mutationId for a network retry. Show pending + manual
// handoff of result.delivery.token; no message was automatically sent.

await client.manageUsers.patch(member.id, {
  mutationId: uuidv7(),
  baseVersion: member.version,
  changes: { role: assignableRoleSchema.parse(form.roleId) },
});
// After any save, use the returned/refetched version for later edits/revoke.
```

Invitee acceptance needs its own integration flow: sign in with the invited phone
(or development self-registration), call `manageUsers.accept(invitationId,
{ mutationId, token })`, then switch to result.member.businessId through auth.
Web serves `/accept-user-invitation/:id` with the token in the URL fragment.
It opens before business selection, reuses the existing account sign-in and
enabled development registration, and asks the authenticated user to accept
explicitly. After acceptance, Web switches into the invited business and replaces
the invitation route with the dashboard. The owner-side share dialog only holds
the token in memory. Opening or refreshing the invitations list cannot recover
an earlier link. Use Resend Invitation to generate a replacement.

### Roles and the deferred permission boundary

Shared role IDs: `owner`, `partner`, `salesman_edit`, `salesman_view`, `delivery`,
`stock_manager`, `accountant`, plus backward-compatible `manager` and `staff`.
Existing data is not relabelled. `owner` is never assignable through this module;
owner memberships cannot be edited, revoked or self-removed through these APIs.
Ownership transfer/recovery remains a separate workflow. Partner does not grant
ownership. Accountant/CA uses the normal invitation lifecycle with a role preset.

**Role assignment is stored, but salesperson/stock/delivery/accountant restrictions
across items, sync, reports and financial APIs are not implemented yet.**
Existing owner-only settings guards remain; non-owner item access retains its
existing behavior. Neither clients nor callers should treat role labels as a
completed authorization matrix. Catalog returns
`permissionEnforcement: "owner-only-user-management"`. No individual overrides or
custom roles are accepted. Portable schemas/catalogs live in `@pos/contracts`.

### Requests, lifecycle and identity

Create an invitation with client UUIDs `id`, `membershipId`, `mutationId`, canonical
E.164 `phone`, required `displayName`, assignable `role`, and optional nullable
`email` (defaults null). No password, tenant ID, arbitrary permissions or global
identity changes are accepted. At most one unexpired pending invitation per
business/phone; an active member cannot be invited again. Concurrent requests
serialize on the business row. Invitation creation does not create a global user
or give business access. Pending/expired invitations can be cancelled; resend
rotates the version/token and sets a fresh seven-day expiry. To change a pending
invite's identity/role, cancel it and create a new invitation.

Member PATCH: `{ mutationId, baseVersion, changes }`, where `changes` may contain
`displayName`, nullable `email`, and an assignable `role`. Empty/unknown changes
are rejected. Name/email are **business-local**; global phone/name/password and
memberships in other businesses remain intact. Revoke, resend and cancel take
`{ mutationId, baseVersion }`. Repeated transitions with a fresh mutation ID are
conflicts. Re-add requires a new invitation/acceptance, reuses the old membership
ID, increments its version and preserves history. The proposed new membershipId
on that invitation is replaced with the existing revoked membership ID.

Invitation acceptance takes `{ mutationId, token }`. The invitee must first sign
in through the configured auth method, including a valid account-only session.
The account phone must match the invitation. Existing credentials are never reset.
New development users complete password signup with the mock signup code and
their own first business before accepting. Production enrollment and verified
phone ownership remain dependent on production authentication.
Acceptance returns membership data, not tokens: switch business through
`/auth/switch-business` to obtain the selected-business session.

Delivery is currently **manual token handoff**, not a sent SMS/email or a hosted
invitation landing page. Clients may build their own invitation UI/link and should
keep the bearer capability out of query-string logs. Only create/resend returns
it. The server derives a domain-separated HMAC capability over business, invitation
ID and version; no raw capability is stored in DB/replay/audit/sync. Changing the
server signing secret invalidates outstanding links. Cancelled, accepted, expired,
rotated, mismatched and tampered invitations cannot be accepted.

### Responses and queries

A member contains `id` (membership ID), `businessId`, `userId`, `phone`, nullable
`displayName`/`email`, `role`, `status` (`active`/`revoked`), `version`, `createdAt`,
`updatedAt`, nullable `revokedAt`. Legacy display names fall back to the global
name until a local one is set. No password or refresh token is returned.

An invitation contains `id`, `businessId`, `membershipId`, `phone`, `displayName`,
nullable `email`, `role`, derived `status` (`pending`/`expired`/`accepted`/`cancelled`),
`version`, `createdByUserId`, nullable `acceptedByUserId`, timestamps `createdAt`,
`updatedAt`, `expiresAt`, nullable `acceptedAt`/`cancelledAt`. Expiry is computed
at read time without background writes. Accepted/cancelled states take precedence.

Member queries: `search` (literal substring, name/phone, max100), `status`
(`active` default, `revoked`, `all`), optional `role`, `sortBy` (`name` default or
`createdAt`), `sortOrder` (`asc` default or `desc`), `page` (default1), `pageSize`
(default25/max100). Stable ID tie-breakers; totalCount uses the same filters.
Invitation queries: `status` (`pending` default, `expired`, `accepted`, `cancelled`,
`all`), page/pageSize. Newest first with ID tie-breaker. Member summary counts
are business-wide, independent of search or pagination.

Summary explicitly returns seats `{ enforced: false, limit: null, source:
"unconfigured" }`; capabilities are manualInvitations=true, automaticDelivery=false,
granularPermissions=false, caReportDelivery=false. We do not copy myBillBook's
three-seat plan or invent a working billing/entitlement/report system.

### Audit, sessions and retries

Activities are server-produced **user-management events**, not mock financial
transactions. Actions: `invitation.created`, `invitation.resent`,
`invitation.cancelled`, `invitation.accepted`, `member.updated`, `member.revoked`.
Each retains stable actor/target IDs, actor name/role and target name/role snapshots,
previous role and server time. The feed does not retrofit historical settings or
transactions into audit records. Actors and snapshots survive membership removal.
Database UPDATE/DELETE is rejected by an append-only trigger.

List/stats both accept optional RFC3339 `from` (inclusive), `to` (exclusive),
`actorUserId`, `action`. List also accepts page/pageSize and sorts newest first,
ID descending on ties. No dates means all recorded events. Clients convert their
calendar presets to explicit offset timestamps. Invalid/reversed ranges are400.
The stats count matches the filters supplied; pass only dates for a date-wide card.

Writes recheck the owner under a business lock. Record versions, actor/operation/
normalized-request-bound mutation replay, immutable audit and sync invalidations
commit atomically. Same request/actor/mutation returns its original result after
later edits; mismatched reuse returns409. A historical create/resend replay may
return an old link, which cannot bypass the current DB version/status/expiry.
Acceptance replay during membership revocation is denied. Replays never reapply
state or extend expiry. Invalid/failed mutations reserve nothing.

All online tenant requests now check active membership, its session version and
current database role. Revoke increments the session version and revokes the
business's refresh tokens. Old tokens remain invalid after re-add; existing
account/other-business access remains separate. Revoked tenant access returns403
`membership_revoked`; `/account/me` strips that stale selected business so account
recovery/switching is still possible. Requests already in flight and locally cached
offline data cannot be retroactively erased. Detailed cross-module allow/deny rules
remain deferred.

Membership/invitation/audit changes publish sanitized invalidations:
`member`/`user-invitation` payload `{ id, version }`, `user-activity` payload `{ id }`.
No user contact data, tokens or activity contents enter the common sync feed.
Owners refetch management endpoints; any member can refetch their own membership.
Client invalidation handling/offline materialization remains integration work.

Errors:400 strict validation/range;401 authentication;403 owner/membership/identity
restriction;404 missing/foreign/deleted business/member or invalid capability;
409 stale version, duplicate/terminal transition, protected ownership or replay/ID
collision. All IDs remain UUIDs; writes must carry fresh client-generated mutation IDs.

### Shared client and migrations

Use `client.manageUsers.self/list/get/roles/summary/invite/invitations/resend/cancel/
accept/patch/revoke/activities/activityStats` from `@pos/api-client`, with each
platform's existing token-storage adapter. The client validates the shared schemas.
Express and OpenAPI consume the same request/response definitions. Teammates must
still connect their screens; sample UI users/roles are not authority.

Apply generated migration `0007_manage_users` and manual migration
`0003_manage_users_roles` using `pnpm --filter api db:prepare` or normal Docker
startup. The historical manual0002 file is preserved; the new manual migration
expands its role constraint. Invitations and audit have FORCE RLS. Memberships
remain system auth data, always explicitly scoped by the verified business/user
in management queries. Existing memberships/refresh records default to session
version1, preserving pre-migration sessions until their membership is revoked.

## Verification

On2026-11-03 all43 registered operations matched generated Swagger, including14
Manage Users operations. Shared checks and18 workspace typecheck/test tasks passed;
all4 builds passed. All87 integration tests passed with zero skips on disposable
PostgreSQL and an isolated Neon clone. Real migration upgrade/repeat passed; the
clone was deleted. Shared Neon has migrations through0007/manual0003 and16
FORCE-RLS tables; health/Swagger returned200 and unauthenticated members returned401.

On 2026-12-03, the Web browser suite used disposable PostgreSQL to verify both
Manage Users entry points, owner invitations, wrong-account rejection, Staff
acceptance and roster linkage, role changes, management activity, revocation,
and the CA variant of Add User at desktop and narrow browser widths. The suite
also verifies the CA Reports Sharing shortcut, its disabled save controls,
optional email validation and submission, the CA-only role, lost-response retry,
link copy, renewal, cancellation and preset/custom activity date ranges. The
test database and temporary browser artifacts were removed. Desktop/mobile
integration and granular permissions remain open in the backlog.

The directory follow-up verifies Pending and Joined in the same table,
staff access panels and edit/revoke, invitation renew/cancel on a narrow
viewport, and reopening a later-page invitation after refresh. The browser
fixtures used disposable PostgreSQL. The test databases and temporary browser
artifacts were removed.

On 2026-12-04, the focused Web browser suite verified filter alignment, the
read-only Edit User dialog for pending invitations, joined role saves, and the
shared detail layout across Manage Users, Parties, Inventory and Staff Attendance.

## Reference findings needed for later permissions

myBillBook web9.25.2,2026-11-03: UI inspection and REA analysis of13 selected GETs
from the user's28-record HAR. Preserve that original, ignored at
`docs/investigations/manage-users/private/manage-users.har`; SHA-256
`e8bb3fd8aafae105b5550130f730d51ee5c36d3eaba9831755a7bd0ad40a4403`.
Generated derivatives were deleted. REA analyzed historical recordings, not an
independent live deployment. No invite, role save, user deletion, purchase or CA
report setup was submitted. Other roles/platforms and successful writes remain
unverified. Remaining actions are USERS-01..13 in the single backlog.

- One Admin and two Partners were joined, all disabled_via_subscription=false.
  Name/phone search and sorting worked; the user-count card stayed business-wide.
  Admin had no row menu, Partners had Edit/Delete. Edit locked name/mobile and
  offered the two Salesman variants, Delivery Boy, Stock Manager and Partner.
- Staff addition was gated: multi_user had allotted_value=3,available_value=0,
  is_count_based=true,source=plan. This does not prove expiry or a universal limit.
  The separate CA form offered CA only, optional email and current business;
  adding elsewhere required switching businesses. Invalid draft inputs left Save
  enabled; no submit was attempted. ca_user_role,user_activity,ca_report_sharing
  were separate non-count plan entries, not proof of unlimited seats/report setup.
- GET `/api/web/companies/{id}/all_users?include_deleted=true` returned `{users}`.
  User fields: user_id,email(nullable),user_name,mobile_number,role,permissions,
  disabled_via_subscription,status. Sampled roles were admin/partner and status
  joined. No separate membership ID or pagination metadata was returned.
- Admin had154 unique permission keys, each Partner142, with no Partner-only keys.
  Both include show_all_users, while add_user/remove_user/update_user_role were
  Admin-only. An Admin-only mutation row does not prove Admin-only user-list reads.
  The full returned keys and76-row UI matrix below are future research references,
  not a completed POS permission catalog or verified allow/deny behavior.
- GET `/api/web/audit_trail/activities` returned `{version_list}`; stats returned
  `{total_count}`. Default four rows were two purchase_record/two sales_invoice
  creates by a Partner. Event fields: opaque24hex id,operation_type,
  operation_entity,user_name,role,version_meta{total_amount,contact_name,
  invoice_number},invoice_number,mbb_id,created_at,version_type=voucher.
  created_at included+05:30; observed integer amounts matched displayed rupees,
  but fractional scaling was not tested. POS keeps integer paise.
- Activity queries used start_date/end_date,sort_by=created_at,sort_order=desc,
  page=1,per_page=15 and optional user_id,operation_type=backdate/update,
  version_type=voucher. You/backdate/update returned empty rows. Last30Days
  2026-10-05→2026-11-03 counted4; Today counted0. Stats URLs supplied dates only,
  without actor/action filters. Create/delete isolated-filter requests, page2,
  custom applied ranges, actor-history semantics and transaction links remain open.
- UI actions: All Transactions, Edited Old Transaction (one day after creation),
  Edited Any Transaction, Deleted Transaction, Created Transaction. Date choices:
  Today, Yesterday, This Week, Last Week, Last7Days, This Month, Previous Month,
  Last30Days, This Quarter, Previous Quarter, Current Fiscal Year, Last365Days,
  Custom Date Range. Custom Start/End/Cancel/OK was inspected, not applied.
- Reference requests carried client:web/company-id; POS still trusts verified
  signed context. The HAR's one POST was background firebase_token registration,
  not user management. A normal browser navigation to the list URL returned
  ERR0010 while app XHR succeeded; no credentials were extracted or guessed.

### Live Web inspection — 2026-12-03

Observed in the selected business on myBillBook Web 9.30.1. This pass inspected
the browser UI and opened settings, dialogs and a voucher. No forms were
submitted and no network capture or account data was saved.

- **Users list.** Number of Users and Activities Performed switch the content
  under a shared header. The user list has name/mobile search, a sort control
  on User Name, role and status. The current user appeared as You / Admin
  without row actions. Staff rows showed Joined or Invitation Sent and a hint
  directing role changes to Staff Management. The header help opened a
  feature-by-role permissions matrix.
- **Add Your CA.** The button opens a dialog titled Add User even when the
  general user action is seat-gated. It asks for Name, Mobile Number, optional
  Email ID and the current Business. The role is preselected as CA, and its
  dropdown contains CA alone. The Business field directs the user to switch
  businesses first. The information panel describes access except changing
  Settings and automatic email/WhatsApp report sharing. The blank form shows
  Cancel and a disabled Save. Saving, invitation delivery and permission
  enforcement remain unverified. POS matches the observed form fields and uses
  the existing accountant invitation API to generate the manual share link.
- **Add New User and Edit.** This business showed “You’ve reached your user
  limit” and an upgrade offer from Add New User. The create form with a free
  seat remains unverified. Both sampled Partner menus and the sampled joined
  and pending Staff menus exposed Edit User alone in this session. The earlier
  capture recorded Delete for Partners. Edit locks name/mobile. The Partner
  role picker showed Staff disabled, plus the two Salesman roles, Delivery Boy,
  Stock Manager and Partner. Editing an existing Staff row showed Staff and
  information about attendance, payslips, location tracking and taking orders
  in the Staff app. Actual role changes and Staff permissions remain unverified.
- **Activity.** Search, user (including You), transaction-action and date
  filters sit above the time, action, transaction and actor columns. Created,
  edited and deleted vouchers were visible. The Today preset changed the card
  from 19 for Last 30 Days to 0 and showed the filtered empty state. A sampled
  sales activity opened its voucher with Version History. Custom date controls
  were opened and dismissed before applying a range.
- **CA Reports Sharing.** The separate Settings page opened a CA Details dialog
  with required name and WhatsApp number, optional email and Save Details.
  The page also showed Enable Sharing and Save Changes. It states that GSTR
  reports are scheduled for the first of each month. The UI displayed the next
  scheduled start as 2027-01-01. Actual scheduling and delivery were not tested.

### Manage User detail reference

The user-supplied screenshot shows a Manage User view with searchable user
navigation containing joined and invited Staff. The selected staff member has
Role and Access, Attendance & location, Orders and Collect payment cards, with
Edit, delete and Get Staff App link actions. POS uses its standard header,
directory and shared controls to surface the same navigation and the
capabilities described above. The original screenshot contains account data
and was kept in the conversation without creating a repository copy.

## Captured permission identifiers

Kept because the user deferred permission implementation. Exact returned keys
for the sampled Admin/Partners follow; other roles have UI declarations only.

### Admin-only keys (12)

```text
view_shared_ledgers, update_shared_ledgers, add_user, remove_user
update_user_role, reset_company, update_company_settings, create_custom_theme
delete_custom_theme, statement_show, statement_update, invoice_copilot
```

### Admin/Partner shared keys (142)

```text
create_sales_invoice, update_sales_invoice, delete_sales_invoice, show_sales_invoice
create_purchase_record, update_purchase_record, delete_purchase_record, show_purchase_record
create_quotation, update_quotation, delete_quotation, show_quotation
create_payment_in, update_payment_in, delete_payment_in, show_payment_in
link_payment_in, create_payment_out, update_payment_out, delete_payment_out
show_payment_out, link_payment_out, create_credit_note, update_credit_note
delete_credit_note, show_credit_note, create_credit_memo, update_credit_memo
delete_credit_memo, show_credit_memo, create_debit_memo, update_debit_memo
delete_debit_memo, show_debit_memo, create_debit_note, update_debit_note
delete_debit_note, show_debit_note, create_expense, update_expense
delete_expense, show_expense, create_delivery_challan, update_delivery_challan
delete_delivery_challan, show_delivery_challan, create_purchase_order, update_purchase_order
delete_purchase_order, show_purchase_order, create_proforma, update_proforma
delete_proforma, show_proforma, register_gsp_user, create_eway_bill
cancel_eway_bill, create_item, update_item, delete_item
show_item, bulk_import_item, bulk_update_item, bulk_delete_item
stock_adjustment, create_item_category, update_item_category, delete_item_category
show_item_category, create_ledger_category, update_ledger_category, delete_ledger_category
show_ledger_category, create_customer, update_customer, delete_customer
show_customer, create_supplier, update_supplier, delete_supplier
show_supplier, bulk_import_party, daybook, sales_gst
purchase_gst, item_report, invoice_report, purchase_summary
gstr_1, gstr_2, gstr_3b, sales_summary
profit_loss, invoice_profit, stock_summary, godown_stock_summary
item_timeline, low_stock_summary, item_sales_summary, item_report_by_party
rate_list, party_report_by_item, all_party_balance, party_ledgers
expense_txns, expense_category, hsn_wise_gst_report, hsn_wise_sales_report
mbb_pay_statement, payment_in_report, balance_sheet, ageing_report
cnb_txns, item_summary_report, tds_payable, tds_receivable
tcs_payable, tcs_receivable, serial_item_report, show_all_users
vyapar_data_import, register_pmp, update_greeting_info, item_batch_report
create_notes_and_appointments, create_recurring_invoice, update_recurring_invoice, delete_recurring_invoice
show_recurring_invoice, loyalty, tally_export, create_godown
update_godown, delete_godown, stock_transfer, credit
create_offer, update_offer, delete_offer, show_offer
show_offer_links, show_all_offers
```

## Complete displayed permission matrix

This table transcribes the live reference display: **23 groups, 76 rows**.
YES/NO are displayed declarations; Y/N and qualified text are preserved rather
than flattened into booleans. Salesman is a combined column for both edit-access
variants. Account/Profile Settings is the reference label; do not map it blindly
to POS Business Profile permissions. Descriptive role cards are less precise
than the row-level table, especially for Partner and CA.

Sales Vouchers covers Sales, Quotation, Proforma, Payment In, Credit Note,
Delivery Chalan and Online Store. Purchase Vouchers covers Purchase, Payment Out,
Purchase Order and Debit Note, as grouped by the reference.

| Feature               | Permission                                       | Salesman                 | Delivery Boy    | Stock Manager        | Partner              | Admin | Accountant / Advocate              |
| --------------------- | ------------------------------------------------ | ------------------------ | --------------- | -------------------- | -------------------- | ----- | ---------------------------------- |
| Sales Vouchers        | Create (includes edit of item details)           | YES                      | Only Payment    | NO                   | YES                  | YES   | YES                                |
| Sales Vouchers        | Edit                                             | Y/N                      | NO              | NO                   | YES                  | YES   | YES                                |
| Sales Vouchers        | View                                             | YES                      | YES             | YES                  | YES                  | YES   | YES                                |
| Sales Vouchers        | Delete                                           | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Purchase Vouchers     | Create (includes edit of item details)           | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Purchase Vouchers     | Edit                                             | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Purchase Vouchers     | View                                             | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Purchase Vouchers     | Delete                                           | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Expense               | Create, Edit & View                              | Y/N                      | YES             | YES                  | YES                  | YES   | YES                                |
| Expense               | Delete                                           | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Stock Adjustment      | Create                                           | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Items                 | Create                                           | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Items                 | Edit                                             | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Items                 | View                                             | YES                      | NO              | YES                  | YES                  | YES   | YES                                |
| Items                 | Delete                                           | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Items                 | Share Images                                     | YES                      | NO              | YES                  | YES                  | YES   | YES                                |
| Items                 | Category (View)                                  | YES                      | NO              | YES                  | YES                  | YES   | YES                                |
| Items                 | Category (Create, Edit, Delete)                  | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Online Store          | Create                                           | NO                       | NO              | NO                   | NO                   | YES   | YES                                |
| Online Store          | Share link/app                                   | YES                      | YES             | NO                   | YES                  | YES   | YES                                |
| Customers             | Create                                           | YES                      | NO              | NO                   | YES                  | YES   | YES                                |
| Customers             | Edit                                             | YES                      | NO              | NO                   | YES                  | YES   | YES                                |
| Customers             | View                                             | YES                      | YES             | NO                   | YES                  | YES   | YES                                |
| Customers             | Delete                                           | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Suppliers             | Create                                           | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Suppliers             | Edit                                             | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Suppliers             | View                                             | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Suppliers             | Delete                                           | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Reports               | Transaction                                      | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Reports               | Item                                             | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Reports               | Party                                            | Party Statement          | Party Statement | Party Statement      | YES                  | YES   | YES                                |
| Reports               | P&L                                              | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Reports               | Expenses                                         | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Company Settings      | Invoice Settings                                 | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Company Settings      | Item Settings                                    | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Company Settings      | Store Settings                                   | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Company Settings      | Company Settings                                 | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Company Settings      | Account/Profile Settings                         | YES                      | YES             | YES                  | YES                  | YES   | YES                                |
| Company Settings      | UPI Payment Link                                 | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Company Settings      | Delete Data                                      | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Company Settings      | Subscription Plan                                | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Manage users          | Edit User                                        | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Manage users          | Add User                                         | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Manage users          | Remove User                                      | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Manage users          | Change User Role                                 | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| App Settings          | Security and Backup Settings                     | YES                      | YES             | YES                  | YES                  | YES   | NO                                 |
| App Settings          | Change Language                                  | YES                      | YES             | YES                  | YES                  | YES   | NO                                 |
| Reminders             | Low Stock                                        | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| Reminders             | Yesterday’s Sales Summary                        | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| Reminders             | Due                                              | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| Reminders             | Overdue                                          | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| Reminders             | WhatsApp Reminder for Collection                 | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| Reminders             | Online Store order notification (WhatsApp + SMS) | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| Reminders             | Automatic SMS                                    | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Reminders             | Outstanding Payment                              | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Bulk Item Upload      | All (Create, Delete, Edit & View)                | NO                       | NO              | YES                  | YES                  | YES   | YES                                |
| Vyapar Data Import    | —                                                | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Rating                | —                                                | YES                      | YES             | YES                  | YES                  | YES   | YES                                |
| Referral              | —                                                | YES                      | YES             | YES                  | YES                  | YES   | YES                                |
| Conflict Resolution   | —                                                | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Cash & Bank           | Transfer                                         | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Cash & Bank           | Add/Reduce Money                                 | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Cash & Bank           | Edit Bank Acc                                    | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| Cash & Bank           | Download Statement                               | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Cash & Bank           | View Transactions                                | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| Cash & Bank           | Add New Acc                                      | NO                       | NO              | NO                   | NO                   | YES   | NO                                 |
| SAM                   | Add Staff                                        | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| SAM                   | Attendance Settings                              | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| SAM                   | Mark Payment                                     | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| SAM                   | View Payroll Details                             | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| SAM                   | Download Salary slips                            | NO                       | NO              | NO                   | YES                  | YES   | YES                                |
| E-Invoicing           | Generate E-invoice                               | No (Without Edit Access) | NO              | NO                   | YES                  | YES   | YES                                |
| E-Invoicing           | Download                                         | No (Without Edit Access) | NO              | NO                   | YES                  | YES   | YES                                |
| E-Invoicing           | Cancel                                           | NO                       | NO              | NO                   | YES                  | YES   | NO                                 |
| SMS Marketing         | Create & send Campaign                           | No (asks to upgrade)     | NO              | No (asks to upgrade) | No (asks to upgrade) | YES   | Yes but no party names are visible |
| Send Manual Reminders | Send Payment Reminder                            | YES                      | NO              | NO                   | YES                  | YES   | NO                                 |
