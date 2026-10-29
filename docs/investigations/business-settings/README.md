# Business profile and settings investigation

Observed 2026-10-29, Asia/Calcutta. Reference UI: myBillBook web app, displayed
version 9.25.1. Source route: `https://mybillbook.in/app/settings/company`.
Status: **UI inventory, source comparison, and a recorded City edit/save/restore
completed; validation, permission matrix, and cross-platform coverage unresolved.**

The account is a test business with an expired plan according to the user. We did
not independently identify the exact current plan or the signed-in user's role.
The inspected business differs from the one initially visible on the dashboard;
no records from those businesses were combined or copied into this report.

## Evidence and scope

[Normalized UI observations](evidence/ui-observations.json) contain field labels,
selector options, client attributes, limitations and local evidence IDs. These
`UI-BIZ-*` IDs are report references, **not REA-generated Evidence IDs**. Business
names, phone/email values, addresses, credentials and document contents are omitted.

The Chrome connector supplied accessibility text and read-only DOM observations.
Some fields are inside shadow DOM, so an initial light-DOM-only inventory omitted
them; a later shadow-DOM-aware inspection established the limits reported below.
The initial inventory did not save settings. A follow-up network pass saved a
small City edit, restored the original City, and verified persistence after a
reload. No business, invoice, user, or financial-year record was created,
removed, or closed.

REA's live browser tools require a loopback DevTools endpoint, which the current
Chrome connector does not expose. Instead, Chrome's native Network panel supplied
an offline HAR. REA successfully analyzed a redacted four-record derivative.
See [recorded API findings](network-findings.md), the
[capture manifest](evidence/capture-manifest.json), and
[REA summary](evidence/rea-summary.json) for provenance and limitations.

## Observed profile fields

| Visible field | UI evidence | Current backend gap |
| --- | --- | --- |
| Business Name | Required marker; text field | `name` exists in create/schema; no profile update/read endpoint |
| Company Phone Number | Text, maxlength 11 | `phone` column exists but create schema/service do not accept it |
| Company E-Mail | Text | No business email field/API |
| Billing Address | Multiline | No address field/API |
| State | Selector, 38 observed labels including Foreign Country/Other Territory | `stateCode` exists; reference wire IDs and canonical code mapping unknown |
| Pincode | Text, maxlength 6 | No pincode field/API |
| City | Text | No city field/API |
| Are you GST Registered? | Yes/No radios; DOM name `isGSTRegistered` | Optional `gstin` exists but no explicit registration-state flag |
| PAN Number | Text, maxlength 10 | No PAN field/API |
| Business Type | Multi-select: Retailer, Wholesaler, Distributor, Manufacturer, Services | No classification list |
| Industry Type | 58 rendered labels | No industry catalog/field |
| Business Registration Type | Eight rendered labels | No registration-type catalog/field |
| Additional business details | Label/value pair, each maxlength 200; Add button; examples mention MSME/website | No bounded custom-field representation |

`UI-BIZ-001` through `UI-BIZ-004` support this table. Maxlengths are observed client
attributes, not verified API limits or official tax/phone validation rules.
Business Name's native input `required` attribute was false despite the visible
required marker; custom validation may exist. Server behavior remains unknown.

The GST-registered branch was not changed. A GSTIN editor and conditional rules
were not observed in this account state; that is not evidence they do not exist.
Do not infer a registration flag merely from a nullable GSTIN in our model.

## Adjacent capabilities visible in this view

- Enable e-Invoicing: disabled in the observed form. The reason could involve
  registration state, plan, or permissions; no cause was established.
- Enable TDS and Enable TCS: controls visible. Their calculation/transaction
  effects are unknown and must not be invented from toggle labels.
- Signature: an empty signature-box mode and a Remove action were visible.
  Actual upload/asset handling, MIME limits and storage authorization are unknown.
- A note says terms/conditions and signature appear on invoices. This inspection
  did not establish an editable terms field or an invoice snapshot contract.
- Create new business, Close Financial Year, Data Export to Tally and Delete
  Business controls are visible. Their presence proves neither entitlement nor
  implementation behavior; none were invoked. Deletion is described as permanent
  by the reference UI and must not be copied into our append-only design.

These facts are recorded as `UI-BIZ-006` and `UI-BIZ-007`. They define future module
boundaries rather than additions to the initial profile patch endpoint.

## Subscription and staff access

Manage Users loaded. Clicking Add New User opened the reference app's user-limit
paywall, stating an upgrade is needed and presenting a Pro Max recommendation
(`UI-BIZ-005`). The paywall was closed without purchasing or inviting anyone.

Observed: this account cannot enter that add-user flow through the inspected UI.
Unknown: actual role choices, field-level permissions, invitation payloads,
existing-user restrictions and what all plans currently include. Marketing role
text on the paywall is not a verified permission matrix. The exact purchase
needed for complete investigation has not been established.

## What the POS backend already supplies

- [Business schema](../../../apps/api/src/db/schema/businesses.ts): id, name,
  GSTIN, state code, phone, timestamps and soft-delete marker.
- [Create schema](../../../apps/api/src/modules/auth/auth.schema.ts): id, name,
  stateCode and optional GSTIN. The existing phone column is not populated here.
- [Account routes](../../../apps/api/src/modules/auth/auth.routes.ts): create a
  business and return verified token context. `/account/me` is not a profile API.
- [Auth service](../../../apps/api/src/modules/auth/auth.service.ts): business
  creation/owner membership and membership-checked business selection; only
  id/name/role summaries are included in sessions.
- [Tenant wrapper](../../../apps/api/src/db/tenant.ts), RLS/manual SQL, and
  [sync helper](../../../apps/api/src/db/sync.ts) are available for new writes.

At the investigation baseline, no full business-profile GET/PATCH route, profile
version, classification/custom fields, catalogs, or mutation deduplication existed.
These have now been implemented: see [the current profile contract](../../business-profile.md).
The remainder of this source comparison describes the pre-implementation baseline. The current
business-creation service does not append a business entity to the sync log. The
implementation proposal must address creation publication and read compatibility,
not just add an update route. The current `sync_log.version` is a smallint, which
must be considered if introducing a wider profile version.

## Recommended first implementation boundary

Implement business profile/contact/address metadata, explicit registration
metadata, classifications and bounded custom fields first. Keep settings and
profile reads/writes separate from authentication. Preserve existing signup,
business creation and business-switching clients.

Financial-year closing, financial calculations, staff grants, subscription
purchases, permanent deletion, Tally export and document assets need separate
specifications. See [the concrete backend proposal](backend-proposal.md).

## Outstanding capture checklist

| Question | Required evidence | Status |
| --- | --- | --- |
| Which API loads the profile? | Settings-page network recording including response | GET `/api/web/companies`, 200 captured |
| Which API saves it? | Test edit, save request/response, subsequent read | PUT `/api/web/companies/{id}`, edit/restore 200 and final GET captured |
| Which fields are required/normalized/rejected? | Controlled test cases and server responses | Not performed |
| What appears when GST registration is enabled? | Draft UI branch plus subsequent capture where authorized | Not inspected |
| What is permitted by each role? | Staff-role sessions and unlocked user configuration | User flow gated |
| Is saving enabled under the expired plan? | Save attempt in this test business | City save succeeded; exact plan/entitlements still unknown |
| What do Android/Windows use? | Artifacts and platform recordings | Not supplied |

The offline REA pass is now complete for this City workflow. Raw captures stay
in the ignored `private/` folder; only the documented redacted derivative, JSON
field shapes, digests and findings belong in reviewable project evidence.
A purchase, invitation, deletion or financial-year operation was not performed.

## Local setup limitation

`apps/api/.env` is absent. No existing development database was selected or
migrated during this investigation. The previously prepared auth migrations
remain ready for the intended environment; no connection settings are guessed.
The subsequent profile implementation adds generated migration 0004 and an
explicit-tenant backfill script; these were tested only on disposable databases.
