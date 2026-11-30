# Invoice Settings backend

The backend stores and synchronizes business-scoped invoice preferences. It does
not render production invoice documents or implement the full bank ledger,
printing, media, historical-price lookup or AI services. Financial invoice
posting/pricing/revisions are implemented separately in [Transactions](transactions.md). The reference field mappings below preserve
useful research; all remaining work is in [the single backlog](project-backlog.md).
This is not a claim of complete myBillBook feature or cross-platform parity.

## Endpoints

| Method and path                              | Access                                               | Result                                                  |
| -------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------- |
| `GET /businesses/invoice-settings/catalogs`  | Signed-in account, with or without selected business | POS document/theme/column IDs, limits and capabilities  |
| `GET /businesses/current/invoice-settings`   | Any active selected-business member                  | Complete settings and audit metadata                    |
| `PATCH /businesses/current/invoice-settings` | Selected business; owner                             | Complete saved settings or the original replay response |

All three responses use `Cache-Control: no-store`. Business identity comes from
the verified token. Tenant/actor/asset IDs, unknown fields and financial/provider
flags cannot be supplied as setting changes. Bank/QR selectors now accept active,
tenant-owned bank account IDs; signature assets remain read-only null. See the
[bank accounts guide](bank-accounts.md) for account creation, eligibility, QR
generation and lifecycle restrictions. Catalog bankSelection is true; other
dependent capabilities remain disabled.

See the [complete default GET response](examples/invoice-settings-response.json).
`schemaVersion` describes the preference document format; `version` controls
concurrent writes. They are separate from the Business Profile version.

## What is stored

| Group under `invoiceSettings.values` | Settings                                                                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `general`                            | Party balance, free quantity, item description, alternate unit, phone, timestamp, price-history preference, luxury sharing preference, item image, purchase price and image sharing |
| `invoiceDetails`                     | PO/e-way/vehicle visibility; invoice custom fields                                                                                                                                  |
| `partyDetails`                       | Party custom fields for invoice presentation                                                                                                                                        |
| `itemTable`                          | Quantity/rate/batch/expiry/manufacturing column labels, visibility and order; custom columns                                                                                        |
| `appearance`                         | Nine built-in theme identifiers, sharing theme and dark/light hex colors                                                                                                            |
| `terms`                              | Default text plus independent overrides for all ten document types                                                                                                                  |
| `signature`                          | None, empty space or dummy placeholder; receiver signature field                                                                                                                    |

Invoice/party custom fields contain `{id, label, defaultValue, visible}`. Custom
columns use the same contract. IDs are client-generated UUIDs normalized to
lowercase; `visible` defaults to true if omitted. Labels trim surrounding spaces;
terms/default values preserve whitespace and newlines. Render these values as
plain text, never HTML. Renaming a label keeps its ID; removing a field replaces
the corresponding array without that entry. Each array requires unique IDs.

Built-in columns must appear exactly once; their array order is the requested
order, including hidden columns. Custom columns have their own ordered array.
Interleaving custom and built-in columns is not a supported contract. Custom
column labels are metadata, not new money/tax calculation types.

Industry and business profile custom fields continue to use the existing
Business Profile API. Do not duplicate that state in Invoice Settings. The
reference's `business_additional_settings` wire semantics have not been proven
equivalent to our profile custom fields.

## Read, edit and retry

```ts
import { createApiClient } from "@pos/api-client";
// Inject platform-specific token storage and the public API base URL.
const client = createApiClient({ baseUrl, tokens });
const catalogs = await client.invoiceSettings.catalogs();
const { invoiceSettings } = await client.invoiceSettings.current();
const saved = await client.invoiceSettings.patch({
  mutationId, // a fresh client UUIDv7 for this edit; retain it for retries
  baseVersion: invoiceSettings.version,
  changes: {
    general: { showTimestamp: true },
    terms: { documents: { "sales-invoice": "Payment due within 15 days." } },
  },
});
```

Omitted groups and fields retain their values. Supplied arrays replace the whole
array, including an empty array to clear it. Terms document maps merge by document
type. `null` means inherit `terms.defaultText`; `""` explicitly suppresses terms.
Use `resolveInvoiceTerms(values, documentType)` from `@pos/contracts` everywhere.
The default text starts empty; the application does not invent commercial/legal
terms. All ten supported IDs are exported as `INVOICE_DOCUMENT_TYPES`.

The schema enforces the observed terms editor limit of 500 characters. The bounds
of 20 custom fields/columns per group, 200-character labels and 500-character
default values are POS policy, not verified myBillBook server limits. All schemas,
types, catalogs, defaults, merge behavior and terms resolution live in
`@pos/contracts`; clients must import them rather than recreate them.

`changes.bankAccountId` and `changes.paymentQrBankAccountId` are independent root
selectors. The display account must have details, and the QR account must have
UPI; both must be active and belong to the selected business. Null clears either.
These selectors are not part of `values` and do not change group merge behavior.

A business without persisted settings receives version 0, null audit metadata and
explicit schema-v1 defaults. GET creates no row or event. Its first PATCH uses
baseVersion 0 and creates version 1. New businesses and older businesses behave
the same way; existing profile creation responses stay compatible.

On a 409 version conflict, fetch current settings and let the user reconcile their
draft. Send the reconciled edit with a new mutation ID and current version. For a
lost response or transient transport failure, retry the identical normalized
request with its original mutation ID and base version. The original response is
returned even if a later edit exists. Never reassign a mutation ID to a different
actor, operation or payload. Replays do not create extra events.

## Storage, sync and migration

`business_invoice_settings` holds one versioned JSON document per business.
Migration `0005_invoice_settings.sql` enables and forces RLS, including the policy,
in the same generated migration transaction. The role must be NOSUPERUSER and
NOBYPASSRLS. Apply with the existing root Docker migration service or:

```bash
pnpm --filter api db:prepare
```

Migration 0006 adds the two nullable bank-selection columns and composite tenant
foreign keys. Existing settings keep their values/version/audit metadata and
receive null selectors. Account mutations use the same business lock so archive
and required-data removal cannot race a new settings selection.

The settings row, actor-bound replay response and one sync event commit in one
tenant transaction. The business row lock serializes first saves, version checks
and retries. Events use `entity: "invoice-settings"`, `entityId: businessId`,
`op: "create"` on first save and `"update"` thereafter, and the full
`invoiceSettings` response object as payload. Seq allocation uses the existing
per-business sync counter. Business Profile edits retain their own versions.

Clients bootstrap Invoice Settings with GET after business selection, including
when the sync feed has no settings event (logical version 0). A feed event is
available for every persisted update, but mobile SQLite materialization, outbox
editing and the sync loop are not implemented by this backend module. Billing
must read its local cached settings when offline and must not wait on this API.
When document rendering is implemented, snapshot resolved presentation/terms
according to the document contract; updating preferences must never
rewrite existing legal invoices.

Development OpenAPI/Swagger imports the same shared schemas. Verification:
`pnpm check:shared`, `pnpm turbo run typecheck test`, and
`pnpm --filter api test:integration` (disposable non-bypass PostgreSQL).

## Reference findings retained for future implementation

Observed in myBillBook web9.25.1/9.25.2 on2026-10-29 and2026-11-02. Findings came
from the UI and Chrome HAR recordings inspected offline with REA. Generated
captures, manifests, summaries and old proposals were removed after consolidation;
those deleted artifacts cannot be used as fresh/live evidence. Our API/validation
rules above are the implemented contract, not copies of reference private APIs.

- The selected company is matched by ID, never list order. GET `/api/web/companies`
  returns settings inside accessible companies. The premium sample's admin and
  enterprise labels do not prove every role, plan or feature is available.
- The premium Show time on Invoices test persisted false→true→false. Save invoked
  PUT `/api/web/companies/company_settings`, POST `/api/web/invoice_copilot/upload_css`,
  PUT `/api/web/invoice_copilot/set_overlay_pref` and broad company PUT; all returned200.
  Subsequent GETs verified persistence. The UI materialized previously empty
  invoice_columns into visible qty/rate defaults, so the full settings object was
  not restored byte-for-byte. No AI prompt/image or media upload was submitted.
- An earlier expired-plan pass returned400 ERR00002 on dedicated settings/theme
  calls while a companion company PUT still persisted the timestamp. The original
  timestamp and complete GET settings were restored. A plan dialog is not proof
  that a multi-request save made no changes. Those errors do not describe the
  later premium account's tested entitlement.
- GET `/api/web/companies/{id}/company_tnc` returned `{tnc,default_tnc}`. POST to
  the same route with `{tnc:{sales_invoice:text},user_id}` saved a temporary value,
  and a second POST with empty text persisted `{type:"sales_invoice",tnc:""}`.
  Editor blank/Save disabled was verified, but the final entire preview was blank:
  default fallback and effective terms rendering remain unverified. Clearing
  materialized an empty record instead of restoring the starting empty list.
  Only sales_invoice writes were tested; other document wire IDs remain unknown.
- Custom-field CRUD, other toggles/themes, server limits/validation, staff roles,
  Android/Windows, rendering, sharing and printer behavior remain unverified.
  Print findings are retained under PRINT-01/02 in the backlog; media stays dummy.

### Visible control to POS mapping

| Area / control                         | Reference evidence and unresolved behavior                                                                                                                                                                                                                                                                                                                                                                                       | Intended repository ownership / current support                                                                                                                                                                                                                                            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Selected-business settings             | Settings are inside accessible-company responses; the selected company was matched by ID and visible name, not list order.                                                                                                                                                                                                                                                                                                       | Implemented bounded tenant GET/PATCH, separate from profile PATCH. Never accept a caller-supplied tenant or broad company JSON.                                                                                                                                                            |
| Built-in invoice theme                 | UI: Luxury, Stylish, Advanced GST (Tally), Advanced GST, Billbook, Advanced GST (A5), Billbook (A5), Modern, Simple. Theme-specific output and reference wire codes unverified.                                                                                                                                                                                                                                                  | Implemented `appearance.theme` and the nine-entry shared catalog; actual document renderer dependent.                                                                                                                                                                                      |
| Theme colors                           | Eight swatches visible; dark/light color strings recorded. Exact accepted palette/custom-color rules unverified.                                                                                                                                                                                                                                                                                                                 | Implemented `appearance.colorDark` / `colorLight`, normalized six-digit hex; actual rendering dependent.                                                                                                                                                                                   |
| Custom theme editor                    | Visible entry, potentially external editing; its persistence/protocol untested.                                                                                                                                                                                                                                                                                                                                                  | Dependent external-theme/editor feature, not a claim that selecting a built-in theme implements custom editing.                                                                                                                                                                            |
| AI styling                             | Prompt, image attachment, selector and suggested actions visible. No generation/attachment was submitted. Ordinary Save also called CSS/overlay endpoints.                                                                                                                                                                                                                                                                       | Dependent AI/CSS pipeline; no generated CSS execution, credits use or media uploads implemented by storing preferences.                                                                                                                                                                    |
| Show party balance                     | UI and `show_previous_balance` shape; mapping inferred.                                                                                                                                                                                                                                                                                                                                                                          | Implemented `general.showPartyBalance`; party-balance computation dependent.                                                                                                                                                                                                               |
| Show free quantity                     | UI and `show_free_quantity` shape; mapping inferred.                                                                                                                                                                                                                                                                                                                                                                             | Implemented `general.enableFreeQuantity`; stock/free-item domain behavior dependent.                                                                                                                                                                                                       |
| Show item description                  | UI and `show_item_description` shape; mapping inferred.                                                                                                                                                                                                                                                                                                                                                                          | Implemented `general.showItemDescription`.                                                                                                                                                                                                                                                 |
| Show alternate unit                    | UI and `show_alternate_unit` shape; mapping inferred.                                                                                                                                                                                                                                                                                                                                                                            | Implemented `general.showAlternateUnit`; unit-conversion domain behavior dependent.                                                                                                                                                                                                        |
| Show company phone                     | UI and `show_company_number` shape; mapping inferred.                                                                                                                                                                                                                                                                                                                                                                            | Implemented `general.showPhoneNumber`; phone value comes from the existing Business Profile contract.                                                                                                                                                                                      |
| Show time on invoices                  | UI + isolated write/reload for `show_timestamp_on_voucher`. Historical tooltip says only when invoice date is today; condition not tested.                                                                                                                                                                                                                                                                                       | Implemented `general.showTimestamp`; document-local date/time rendering and conditional rule need explicit verification/adapter work.                                                                                                                                                      |
| Price history                          | UI visible; exact payload mapping, retrieval and pricing behavior unverified.                                                                                                                                                                                                                                                                                                                                                    | Implemented `general.enablePriceHistory`; price-history retrieval dependent. Do not equate the control to `show_purchase_price` without evidence.                                                                                                                                          |
| Auto-apply Luxury when sharing         | UI visible; exact relationship among `share_theme` and `overlay_prefs` unverified.                                                                                                                                                                                                                                                                                                                                               | Implemented `general.autoApplyLuxuryForSharing` and `appearance.sharingTheme`; reference overlay semantics unverified.                                                                                                                                                                     |
| Industry                               | UI control visible in Invoice Details; company `industry_type` also exists.                                                                                                                                                                                                                                                                                                                                                      | Reuse existing Business Profile catalog/value/update API. Do not create a second independent industry value.                                                                                                                                                                               |
| PO number                              | UI + boolean `po_number`; isolated save not tested.                                                                                                                                                                                                                                                                                                                                                                              | Implemented `invoiceDetails.showPoNumber`; actual invoice value belongs to the invoice module.                                                                                                                                                                                             |
| E-way bill number                      | UI + boolean `eway_bill_number`; isolated save not tested.                                                                                                                                                                                                                                                                                                                                                                       | Implemented `invoiceDetails.showEwayBillNumber`; government e-way generation/integration dependent.                                                                                                                                                                                        |
| Vehicle number                         | UI + boolean `vehicle_number`; isolated save not tested.                                                                                                                                                                                                                                                                                                                                                                         | Implemented `invoiceDetails.showVehicleNumber`.                                                                                                                                                                                                                                            |
| Invoice custom fields                  | Label and optional default-value editor visible. No HTML maxlength; Add/Save not submitted. Historical entries have `{key:string,value:boolean,default:string}`; exact label/enable mapping, limits, duplication, removal, ordering and requiredness unverified.                                                                                                                                                                 | Implemented `invoiceDetails.customFields`: UUID, label, defaultValue and visible (default true); per-invoice values/snapshots dependent. Limits are project policy.                                                                                                                        |
| Party custom fields                    | Separate custom-field section visible; captured `party_additional_settings` is empty. Add/Save not submitted.                                                                                                                                                                                                                                                                                                                    | Implemented `partyDetails.customFields` with the same shared definition; party records and invoice snapshots dependent.                                                                                                                                                                    |
| Business custom fields                 | `business_additional_settings` array shape; no nonempty entry was captured here.                                                                                                                                                                                                                                                                                                                                                 | Existing Business Profile `customFields` owns business metadata. Reference shape/mapping unverified; do not duplicate values in invoice settings.                                                                                                                                          |
| Price/Item and Quantity columns        | UI visible. Save normalized `[]` into `{key:"qty",value:true,default:"qty"}` and corresponding `rate` entry.                                                                                                                                                                                                                                                                                                                     | Implemented `itemTable.columns`: each built-in key exactly once, editable label/visible, array order preserved. Reference label/edit/order rules need verification.                                                                                                                        |
| Batch No., Exp. Date, Mfg Date columns | UI visible; exact reference column keys and effects unverified.                                                                                                                                                                                                                                                                                                                                                                  | Implemented the `batch-number`, `expiry-date`, `manufacturing-date` column preferences; actual data dependent on item/inventory/invoice modules.                                                                                                                                           |
| Add Custom Column                      | Label editor visible; addition/persistence/maximum count/order untested.                                                                                                                                                                                                                                                                                                                                                         | Implemented `itemTable.customColumns` with UUID, label, defaultValue and visible; per-line data and rendering dependent.                                                                                                                                                                   |
| Bank account selection                 | UI visible; `display_bank_account` recorded as string. Source enum/ID semantics unverified.                                                                                                                                                                                                                                                                                                                                      | Implemented independent bankAccountId with active tenant ownership and details required; reference save mapping remains unverified.                                                                                                                                                        |
| Payment QR selection                   | UI visible; `display_qr_code_bank_account_id` recorded as string; UI requires a bank account with UPI to add QR.                                                                                                                                                                                                                                                                                                                 | Implemented tenant-owned paymentQrBankAccountId requiring UPI and local static SVG QR; actual invoice rendering/payment verification remain separate.                                                                                                                                      |
| Terms document selector                | Ten UI labels listed below; complete reference wire enum unknown.                                                                                                                                                                                                                                                                                                                                                                | Implemented ten shared document IDs and `terms.documents` overrides.                                                                                                                                                                                                                       |
| Terms editor and Save                  | Plain textarea with HTML maxlength 500 and separate Save button. The initial empty list coincided with a blank editor and default text in the preview. Saving then clearing `sales_invoice` retained an empty record; editor blank and Save disabled were verified. The final preview pane was entirely blank, so effective rendering/fallback remains unverified. Other document writes, whitespace and server limits untested. | Implemented `terms.defaultText` plus nullable per-document overrides, ≤500 characters. By POS design, null inherits the default and empty string resolves to no terms; this is not claimed reference rendering parity. Default text is initially empty by POS policy. No HTML/CSS parsing. |
| Signature upload                       | Upload from Desktop visible; UI advertises PNG/JPEG, ≤3 MB and dimensions over 300 × 300. No upload was tested.                                                                                                                                                                                                                                                                                                                  | Dummy media only under standing user instruction. S3/storage, file validation and upload endpoints deferred.                                                                                                                                                                               |
| Leave empty signature space            | UI visible; `show_emptybox_for_signature` boolean shape.                                                                                                                                                                                                                                                                                                                                                                         | Implemented `signature.mode` (`none`, `empty-space`, `placeholder`); document rendering dependent.                                                                                                                                                                                         |
| Receiver signature                     | UI visible; `show_emptybox_receiver_signature` boolean shape.                                                                                                                                                                                                                                                                                                                                                                    | Implemented `signature.showReceiverSignature`; rendering dependent.                                                                                                                                                                                                                        |
| Save Changes                           | One save triggers dedicated settings PUT, CSS POST, overlay PUT and broad company PUT; all were 200 in the premium timestamp test.                                                                                                                                                                                                                                                                                               | Implemented bounded mutation is atomic with version/replay/sync. Do not copy the reference's broad multi-request write pattern.                                                                                                                                                            |
| Unsaved drafts                         | Opening/cancelling an empty custom field enabled Save; reload discarded drafts. Print tab switch also dirtied its form.                                                                                                                                                                                                                                                                                                          | UI draft management belongs to client adapters; no backend mutation until explicit client PATCH.                                                                                                                                                                                           |

Terms selector UI labels: Sales Invoices; Credit Note; Debit Note; Delivery
Challan; Proforma Invoice; Purchase Invoices; Purchase Return;
Quotation / Estimate; Sales Return; Purchase Orders. These labels are verified;
the corresponding reference API enum set is not. The focused write verified
`sales_invoice`, but it does not establish all ten codes.

### Captured invoice key mapping

The premium baseline contains **37 top-level keys**. The types below describe
that recorded sample; they are not accepted-input schemas or universal defaults.
All nested keys present in object-valued fields are also listed. Prefix every
reference path in this table with `company_settings.invoice.`.

| Reference key / recorded type                                                                                            | Reference interpretation / boundary                                                                                                                                                                                                              | POS setting or current support                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `po_number`: boolean                                                                                                     | Invoice-field visibility: PO number.                                                                                                                                                                                                             | Implemented `invoiceDetails.showPoNumber`; mapping inferred from UI/shape.                                                                                          |
| `source_tax`: object; `tcs_enable`, `tds_enable`: booleans                                                               | Tax withholding/collection behavior cannot be inferred from flags.                                                                                                                                                                               | Dependent taxation module; not ordinary display settings.                                                                                                           |
| `share_theme`: string                                                                                                    | Sharing theme selection; `theme_luxury` observed in the private baseline; full enum unknown.                                                                                                                                                     | Implemented `appearance.sharingTheme` with the nine POS theme IDs; complete reference enum unverified.                                                              |
| `invoice_theme`: string                                                                                                  | Built-in invoice theme; `theme_luxury` observed in the private baseline; other theme codes unknown.                                                                                                                                              | Implemented `appearance.theme` with the nine POS theme IDs; renderer dependent.                                                                                     |
| `overlay_prefs`: object; `auto_apply_deselected`, `expiry_overlay_selected`, `non_expiry_overlay_selected`: strings      | Overlay selection/automatic application is not established by its key names.                                                                                                                                                                     | Reference overlay state unverified and unsupported; `general.autoApplyLuxuryForSharing` is an explicit POS preference, not a reproduction of all overlay semantics. |
| `vehicle_number`: boolean                                                                                                | Invoice-field visibility: vehicle number.                                                                                                                                                                                                        | Implemented `invoiceDetails.showVehicleNumber`; mapping inferred from UI/shape.                                                                                     |
| `add_kerela_cess`: boolean                                                                                               | Reference key uses this exact spelling; cess calculation/law is outside this capture.                                                                                                                                                            | Dependent tax module; no behavior from names.                                                                                                                       |
| `invoice_columns`: array                                                                                                 | Premium baseline empty; after save contains `key` string, `value` boolean, `default` string. Only `qty`/`rate` literals retained. Historical five-entry sample has this shape for two entries and `{key:string,value:boolean}` for three others. | Implemented `itemTable.columns` and `itemTable.customColumns` with explicit defaults and array order. Complete reference keys/labels/order/limits unverified.       |
| `show_item_image`: boolean                                                                                               | Shape only; not isolated as an editable control in the saved UI inventory.                                                                                                                                                                       | Implemented `general.showItemImage`; media/renderer dependent; reference UI mapping unverified.                                                                     |
| `eway_bill_number`: boolean                                                                                              | Invoice-field visibility: e-way bill number.                                                                                                                                                                                                     | Implemented `invoiceDetails.showEwayBillNumber`; e-way service dependent.                                                                                           |
| `foreign_currency`: boolean                                                                                              | Foreign-currency behavior and amounts require separate design.                                                                                                                                                                                   | Dependent financial module; do not implement from flag.                                                                                                             |
| `einvoice_settings`: object; `einvoice`, `show_qrn_irn`, `export_details`, `reverse_charge`, `ecommerce_gstin`: booleans | E-invoice registration, signed QR/IRN, export/reverse-charge/e-commerce workflows are separate capabilities.                                                                                                                                     | Dependent financial/government integration; no claimed implementation.                                                                                              |
| `tcs_applicable_at`: string                                                                                              | Tax applicability enum unknown.                                                                                                                                                                                                                  | Dependent taxation module.                                                                                                                                          |
| `gsp_register_gstin`: string                                                                                             | Government-service-provider registration metadata.                                                                                                                                                                                               | Dependent integration; not a freely editable display string.                                                                                                        |
| `show_free_quantity`: boolean                                                                                            | General display preference.                                                                                                                                                                                                                      | Implemented `general.enableFreeQuantity`; quantity accounting dependent.                                                                                            |
| `additional_settings`: array                                                                                             | Premium sample empty; historical sample has six entries of `{key:string,value:boolean,default:string}`. Likely invoice custom fields based on UI, but precise key/label/enable/default semantics not isolated.                                   | Implemented `invoiceDetails.customFields` with POS UUID/label/defaultValue/visible schema and documented limits; exact reference transport semantics unverified.    |
| `eway_gsp_registered`: boolean                                                                                           | Registration state with external provider.                                                                                                                                                                                                       | Dependent integration; not a client assertion.                                                                                                                      |
| `is_advanced_invoice`: boolean                                                                                           | Shape only; relation to theme/feature mode unknown.                                                                                                                                                                                              | Unverified; do not expose an unexplained flag.                                                                                                                      |
| `show_alternate_unit`: boolean                                                                                           | General display preference.                                                                                                                                                                                                                      | Implemented `general.showAlternateUnit`; conversions dependent.                                                                                                     |
| `show_company_number`: boolean                                                                                           | Show company phone; value remains Business Profile data.                                                                                                                                                                                         | Implemented `general.showPhoneNumber`; underlying phone comes from Business Profile.                                                                                |
| `show_purchase_price`: boolean                                                                                           | Shape only; relationship to price-history control unverified.                                                                                                                                                                                    | Implemented separate `general.showPurchasePrice`; actual purchase-cost data/authorization dependent. Not treated as price history.                                  |
| `display_bank_account`: string                                                                                           | Reference selection semantics/enum unknown.                                                                                                                                                                                                      | Implemented POS bankAccountId UUID/null with tenant/active/details validation.                                                                                      |
| `new_calculation_used`: boolean                                                                                          | Internal financial-calculation mode; semantics unknown.                                                                                                                                                                                          | Dependent financial migration/design; never reproduce from a flag.                                                                                                  |
| `share_image_whatsapp`: boolean                                                                                          | Shape suggests image sharing; delivery protocol/meaning unverified.                                                                                                                                                                              | Implemented `general.shareAsImage`; actual WhatsApp/image sharing dependent; exact reference behavior unverified.                                                   |
| `show_item_description`: boolean                                                                                         | General display preference.                                                                                                                                                                                                                      | Implemented `general.showItemDescription`.                                                                                                                          |
| `show_previous_balance`: boolean                                                                                         | General display preference.                                                                                                                                                                                                                      | Implemented `general.showPartyBalance`; balance derivation dependent.                                                                                               |
| `invoice_theme_color_dark`: string                                                                                       | Sample `#CD9D23`; reference accepted range/catalog unknown.                                                                                                                                                                                      | Implemented `appearance.colorDark`, normalized six-digit hex.                                                                                                       |
| `invoice_theme_color_light`: string                                                                                      | Sample `#F1E7CF`; reference accepted range/catalog unknown.                                                                                                                                                                                      | Implemented `appearance.colorLight`, normalized six-digit hex.                                                                                                      |
| `party_additional_settings`: array                                                                                       | Empty sample; separate Party Details custom-field UI.                                                                                                                                                                                            | Implemented `partyDetails.customFields`; actual party data dependent; nonempty reference wire shape unverified.                                                     |
| `serialisation_description`: string                                                                                      | Shape only; relation to item serial-number description unverified.                                                                                                                                                                               | Dependent serialization module / further investigation.                                                                                                             |
| `show_timestamp_on_voucher`: boolean                                                                                     | Show time control; false → true → false persisted/reloaded.                                                                                                                                                                                      | Implemented `general.showTimestamp`; strongest verified reference control mapping; renderer dependent.                                                              |
| `show_emptybox_for_signature`: boolean                                                                                   | Empty seller-signature box display.                                                                                                                                                                                                              | Implemented `signature.mode` with `empty-space` option; actual signature media deferred.                                                                            |
| `business_additional_settings`: array                                                                                    | Empty sample; mapping to existing business custom fields not established.                                                                                                                                                                        | Reuse Business Profile for owned business metadata; reference mapping unverified.                                                                                   |
| `invoice_level_discount_applied`: boolean                                                                                | Invoice-discount calculation behavior.                                                                                                                                                                                                           | Dependent domain/invoice module.                                                                                                                                    |
| `display_qr_code_bank_account_id`: string                                                                                | Payment-QR bank linkage; upstream identifier semantics unverified.                                                                                                                                                                               | Implemented POS paymentQrBankAccountId UUID/null with tenant/active/UPI validation; local QR generation available.                                                  |
| `foreign_currency_conversion_rate`: string                                                                               | Currency conversion/calculation rules unknown.                                                                                                                                                                                                   | Dependent financial module; never use floating point.                                                                                                               |
| `show_emptybox_receiver_signature`: boolean                                                                              | Receiver-signature box display.                                                                                                                                                                                                                  | Implemented `signature.showReceiverSignature`; renderer dependent.                                                                                                  |

Related company fields outside this object include `industry_type`,
`sales_invoice_tnc`, `sign_url`, `company_logo`, `thermal_logo` and the broader
company profile. Their presence in a broad company response does not make them
valid Invoice Settings PATCH fields. Existing profile ownership must be reused;
media remains dummy. The separate terms GET returns `{tnc, default_tnc}`.

Do not confuse `invoice.additional_settings` with the separate historical
`item.additional_settings` shape: the latter records
`{key:string,value:string,default:string,hide_column:boolean}`. They are different
configuration structures despite sharing a property name. The observed six
invoice entries do not establish a maximum of six.

## Frontend designer integration

The shared UI has a structured A4 preview designer. Its local
`InvoiceDesignerSettings` / `invoiceDesignerSettingsSchema` contract is distinct
from the persisted `InvoiceSettings` / `invoiceSettingsSchema` API resource.
Both live in `@pos/contracts`; the real adapter needs an explicit mapping.
Designer preview saves are not backend persistence, PDF generation, verified
payment data or permission enforcement. See [the merge boundary](shared-code.md#invoice-settings-merge-boundary).

- Overview route: `/app/settings/invoice`; customization route:
  `/app/settings/invoice/customise`. The latter hides business navigation and
  edits the same preview template. Existing route wrappers own platform navigation.
- `packages/ui/src/workspace/settings/invoice/InvoiceSettings.tsx` composes the
  editor. `useInvoiceSettingsDraft.ts` owns baseline, undo/redo and reset;
  controls and `InvoicePreview.tsx` handle shared presentation.
- Save validates the complete draft; failed saves retain it. Dirty navigation
  uses the existing Save Changes / Don't Save guard. Preview-session persistence
  is governed by the injected workspace adapter, not an invented server contract.
- Labels, order and visibility change presentation, never party/business identity,
  invoice numbering, line prices or totals. Field identity survives renaming.
- Preview bank/QR inputs, seven preview document IDs and designer signature files
  are separate from API catalogs, tenant bank metadata and deferred real media
  uploads. Check shared schemas for current limits; old screenshots do not define them.
- Shared preview rules include supplied company/party data, business-scoped sample
  bank selection, UPI-enabled accounts for QR selection, document-specific terms,
  receiver acknowledgement and amount summaries from `@pos/domain`. None of these
  performs a bank transfer, payment confirmation or financial posting.
- Price History's reference tooltip confirmed five recent prices scoped to the
  chosen party/item, covering sales/purchases. Customer print/share inclusion is
  unresolved; keep operator history separate until decided. Retrieval/application
  rules are tracked as Invoice Settings INV-06 in the backlog.

### Adding a designer field

1. Decide whether it is a template definition, master-data value, invoice value or derived output. Only template presentation belongs in template state.
2. Add stable field ID, schema/default/validation in contracts and export inferred types.
3. Add section binding using shared controls; add preview-model mapping and render binding.
4. Include the field in undo/reset/save and validation; verify visibility leaves invoice calculations unchanged.
5. Update fixture coverage and dictionary. Extend actual platform persistence only when that integration is authorized; never add an app-local fallback schema.

<details>
<summary>Reference control dictionary — observed controls and historical proposals</summary>

Consolidated from the November 3 UI plan. **This is reference/design material,
not the current API contract or an implementation checklist.** V marks controls
seen in the supplied screenshots; P marks proposed behavior. Exact proposed
limits, image rules, preview-only bank policies and document counts below do
not override current shared schemas or the user's media deferral. Hidden panels
were not verified by the screenshots. Current API mappings are documented above;
open work belongs in the single backlog. No standalone plan is maintained.

Legend: **V** = visible in attachments, **P** = proposed to make the requested customization complete. Each row describes one field or an explicitly named family with the same rules. Exact limits below are proposed product constraints, not observed reference limits.

### 5.1 Editor actions and common customization

| Field/control                | Basis | Significance and behavior                                                                                                                                                                                   |
| ---------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save Changes / Save Template | V     | Commit the entire validated draft to the business-scoped preview adapter. Use one save action, rather than conflicting section saves.                                                                       |
| Undo                         | V     | Reverse the last draft edit, including reorder/add/remove. Never reverses a server transaction.                                                                                                             |
| Redo                         | V     | Reapply an undone edit; a new edit clears redo history.                                                                                                                                                     |
| Revert to Original           | V     | Proposed label: Reset to defaults. Reset the draft to canonical defaults for the current business, with confirmation; save still required.                                                                  |
| Visibility                   | V     | Show/hide a presentation field without deleting its underlying value or changing calculations.                                                                                                              |
| Display label                | P     | Rename a caption, e.g. “PO Number” to “Order Ref.”; retain stable semantic ID and original value.                                                                                                           |
| Display order                | P     | Reorder allowed fields inside their section, and item columns inside the table. Keep totals after item rows and preserve document reading order.                                                            |
| Per-field styling            | P     | Font size, weight, text color and alignment through shared style controls. Inherit global defaults unless overridden. No absolute coordinates.                                                              |
| Section styling              | P     | Border, background and spacing presets for each region; constrain combinations to printable layouts.                                                                                                        |
| Template selection / See All | V     | Replace the reference gallery with one customizable template; no marketplace or template library in agreed v1.                                                                                              |
| Create custom theme          | V     | Create your own theme on the overview navigates to `/app/settings/invoice/customise`, the separate full-page customizer. This edits the same active template, rather than creating another template record. |

### 5.2 Style and general switches

| Field                               | Basis                  | Significance and dependency                                                                                                                                                                                                                                                                                                 |
| ----------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Font style                          | V, image 7             | Global invoice typeface. Use a finite available-font catalog; unsupported fonts fall back predictably. Do not depend on a remote font loading for final output.                                                                                                                                                             |
| Invoice text size                   | V                      | Global base size; proposed 8–18 pt. Field overrides inherit when unset.                                                                                                                                                                                                                                                     |
| Theme color / select color          | V                      | Accent for borders, headings and table fills; one state shared by overview and style controls. Proposed swatches plus validated custom hex color.                                                                                                                                                                           |
| Show party balance                  | V                      | Displays derived outstanding balance supplied by a future ledger adapter. Preview uses explicit sample data; does not update/store balances.                                                                                                                                                                                |
| Enable free item quantity           | V                      | Proposed display of a separate free-quantity column. Does not implement stock movement or alter billed quantity. Production semantics need separate billing agreement.                                                                                                                                                      |
| Show item description               | V                      | Optional secondary text beneath item name; wraps without losing the next row.                                                                                                                                                                                                                                               |
| Show alternate unit                 | V                      | Display supplied alternate-unit quantity/name; no inferred conversions or new conversion math in UI.                                                                                                                                                                                                                        |
| Show phone number                   | V                      | Proposed mapping to business phone because the sample header includes it. Party phone has its own setting; clarify this distinction in UI help.                                                                                                                                                                             |
| Show time                           | V                      | Display invoice issue time supplied by invoice data, with explicit business timezone formatting; not the preview render time.                                                                                                                                                                                               |
| Price History                       | V + user clarification | Show the item's last five sales/purchase prices for the selected party. Template stores the enable/disable preference, not historical prices. V1 uses explicit sample history; real transaction lookup is future integration. See section 5.10 for proposed retrieval/display rules and the remaining destination question. |
| Auto-apply luxury theme for sharing | V                      | Reference-only behavior incompatible with one template. Omit this switch; preview/share styling uses the active template.                                                                                                                                                                                                   |

### 5.3 Print

| Field                            | Basis      | Significance and proposed behavior                                                                          |
| -------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------- |
| Page format                      | P          | A4 portrait preview initially; thermal formats require a separate renderer/hardware scope.                  |
| Spacing                          | V, image 8 | Compact / medium / comfortable density controlling row and region padding.                                  |
| Top margin                       | V          | Blank space above content, explicit mm; proposed 0–30 mm.                                                   |
| Bottom margin                    | V          | Blank space below content, explicit mm; proposed 0–30 mm.                                                   |
| Left margin                      | V          | Blank space on left, explicit mm; proposed 0–30 mm.                                                         |
| Right margin                     | V          | Blank space on right, explicit mm; proposed 0–30 mm. Validate combined margins leave usable content width.  |
| Header enabled                   | V          | Reserve/show a page header region. Hidden panel contents are not evidenced.                                 |
| Header text / height / alignment | P          | Plain text header and bounded region height; include in page-fit validation. Proposed repeat on every page. |
| Footer enabled                   | V          | Reserve/show a page footer region.                                                                          |
| Footer text / height / alignment | P          | Plain text footer with optional page-number display; proposed repeat on every page.                         |
| Watermark enabled                | V          | Optional background mark; must not obscure invoice readability.                                             |
| Watermark text / opacity         | P          | Bounded plain text and low-opacity preset; no image watermark in initial scope.                             |

These controls initially configure a paginated screen preview. Real print/PDF fidelity is a later integration milestone and must be labelled honestly. Keep screen and print CSS separate when that milestone is implemented.

### 5.4 Business details

| Field                       | Basis             | Significance and ownership                                                                                                                                                    |
| --------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout 1 / 2 / 3            | V, image 9        | Structured arrangements of business, invoice, bill-to and ship-to regions. Changes arrangement, not data. Define these as named presets with a small diagram.                 |
| Logo enabled                | V                 | Whether the template renders the current business logo.                                                                                                                       |
| Logo image / remove         | V                 | Reference has current image/removal. Proposed v1 uses business-owned asset and links to Business Settings for replacement; hiding it here does not delete the business asset. |
| Logo size                   | V                 | Bounded display width preserving aspect ratio; store a defined unit, not unexplained slider value “50”. Proposed 12–40 mm.                                                    |
| Text / Styling tabs         | V                 | Separate content/visibility controls from appearance for the same field IDs.                                                                                                  |
| Company name                | V                 | Render profile name; proposed display alias override only. It must not silently rename the business or impersonate a different legal identity.                                |
| Slogan enabled / text       | V, partly cut off | Optional short branding line, proposed maximum 120 characters.                                                                                                                |
| Business phone              | V in preview      | Contact number; visibility/label/style here, actual phone edit in Business Settings.                                                                                          |
| Business address            | P                 | Profile address on invoice header, with natural wrapping.                                                                                                                     |
| Business email              | P                 | Optional supplied contact email.                                                                                                                                              |
| Business GSTIN / PAN        | P                 | Profile tax identifiers. Visibility treatment for actual issued tax documents needs agreed invoice rules; preview switches do not establish legal validity.                   |
| Additional business details | V link            | Select/order existing profile details such as website/MSME; manage their actual values in Business Settings.                                                                  |

### 5.5 Invoice details

| Field             | Basis        | Significance and ownership                                                                                                                       |
| ----------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Document title    | V in preview | Heading such as Tax Invoice; proposed caption styling with document-type-aware defaults. Does not change transaction type.                       |
| Copy label        | V in preview | “Original for recipient” marker; presentation of supplied copy context.                                                                          |
| Invoice number    | V in preview | Display existing allocated reference; editable caption/style only. Never changes sequence or numbering policy.                                   |
| Invoice date      | V in preview | Issue date from invoice data; caption/order/style customizable.                                                                                  |
| Due date          | V in preview | Agreed payment deadline when supplied; no fabricated default date.                                                                               |
| Industry type     | V, image 3   | Helps choose display suggestions such as batch columns; reuse industry catalog. Proposed read from business profile, no silent profile mutation. |
| PO number         | V            | Buyer's purchase-order reference; toggle defines template visibility, actual value belongs to each invoice.                                      |
| E-way bill number | V            | Display supplied transport-document reference; does not generate an e-way bill.                                                                  |
| Vehicle number    | V            | Display supplied delivery vehicle registration; not a delivery-tracking feature.                                                                 |
| Add custom field  | V            | Define invoice-level metadata such as “Delivery reference”; value entered in future invoice workflow. Preview uses labelled sample values.       |

### 5.6 Party details

| Field                                   | Basis                  | Significance and behavior                                                                                               |
| --------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Bill To heading / party name            | V in preview           | Identifies buyer; label and style customizable, sourced from invoice party context.                                     |
| Billing address                         | V in preview           | Buyer's billing address, with multiline layout.                                                                         |
| Party phone                             | V in preview           | Customer contact, controlled separately from business phone.                                                            |
| Party GSTIN                             | V in preview           | Customer tax identifier when supplied.                                                                                  |
| Ship To / shipping address              | V layout cards/preview | Delivery destination when different; hide empty region rather than show dummy data.                                     |
| Add custom field / label / Add / cancel | V, image 4             | Creates a reusable party-context field definition. The screenshot's “gh” is example user data, not a built-in field.    |
| Delete custom field                     | V                      | Remove definition from draft after confirmation when sample/user content would be lost. Never delete party master data. |

### 5.7 Item table

| Field/column                   | Basis              | Significance and behavior                                                                                                           |
| ------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Serial number                  | V preview          | Row index for readability; derived from visible item order.                                                                         |
| Item name                      | V preview          | Identifies billed item; remains present in v1 table.                                                                                |
| Description                    | V switch           | Same setting as general description switch; no duplicate independent state.                                                         |
| HSN/SAC                        | V preview HSN      | Classification code supplied by line data; do not infer from item text.                                                             |
| Price/item                     | V, image 5         | Supplied unit price formatted through domain helpers. Visibility never changes amount calculation.                                  |
| Quantity                       | V                  | Billed quantity/unit using shared scaled-quantity formatting.                                                                       |
| Discount                       | V preview          | Display existing calculated discount and optional rate, without new arithmetic.                                                     |
| Tax                            | V preview          | Display domain-calculated line tax and optional rate.                                                                               |
| Line total                     | V preview          | Display existing calculated amount, with explicit tax-inclusive/exclusive fixture semantics.                                        |
| Batch number                   | V                  | Optional supplied lot identifier; no stock/batch management implemented here.                                                       |
| Expiry date                    | V                  | Optional item-batch expiry, formatted consistently.                                                                                 |
| Manufacturing date             | V                  | Optional item-batch production date; validate ordering when both real dates are supplied.                                           |
| Free quantity / alternate unit | V general switches | Same canonical settings as section 5.2; show corresponding supplied row values.                                                     |
| Add custom column              | V                  | Define per-line metadata, e.g. serial number/model; not a formula editor.                                                           |
| Column width / alignment       | P                  | Bounded width allocation and alignment; reject widths that make the chosen page unusable. Wrap long names rather than clip amounts. |

### 5.8 Miscellaneous and totals

| Field                           | Basis                       | Significance and behavior                                                                                                                  |
| ------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Bank account                    | V, image 6 + new references | Select/create business-scoped preview account master data through the dropdown and modal. No backend or ledger write.                      |
| Payment QR                      | V + new references          | Select a UPI-enabled bank account; Add New Payment QR explains the bank-account prerequisite. No independent QR upload or payment request. |
| Terms document type             | V + new references          | Independent terms for the seven visible document types; configuring terms does not implement their transaction workflows.                  |
| Terms and conditions text       | V                           | Business-default terms with optional template override; proposed 2,000 characters, plain multiline text.                                   |
| Terms Save                      | V                           | Reference has a local save button; proposed editor uses one page-level save for atomic draft behavior.                                     |
| Signature source / image upload | V + new references          | Business signature by default, with template-specific desktop upload now included: PNG/JPEG, up to 3 MB, greater than 300 × 300 pixels.    |
| Receiver signature enabled      | V                           | Empty acknowledgement area for recipient signing; does not capture a digital signature.                                                    |
| Notes                           | V preview                   | Supplied invoice notes, separately controlled from terms.                                                                                  |
| Subtotal / quantity summary     | V preview                   | Domain-calculated summary. Mixed units must not be combined into a misleading quantity total.                                              |
| Taxable amount                  | V preview                   | Supplied taxable base from domain calculations.                                                                                            |
| CGST / SGST / IGST breakdown    | V partly in preview         | Show correct supplied tax components by transaction context. No UI-invented tax split.                                                     |
| Grand total / amount in words   | V preview                   | Display shared-calculation result and supplied/shared formatter output. Check existing domain support before extending formatting.         |
| Paid / balance due              | P                           | Optional supplied payment summary; template editor does not allocate payments or mutate ledger.                                            |

### 5.9 Custom definition contract (proposed)

Every custom field/column has: stable ID (identity independent of label), scope (invoice/party/item), label (caption), kind (text/number/date), visibility, order and style overrides. Number fields are metadata only; money fields and formulas are outside this phase. Actual values belong to invoice/party/line data, not template definitions.

Proposed limits: 10 custom definitions per scope, label 1–50 trimmed characters, text value at most 500 characters. Reject blank labels and case-insensitive duplicate labels within a scope; allow Hindi, spaces and punctuation. Optional blank values render nothing. Removing or renaming a definition never silently changes master records. Confirm whether saved-definition deletion should retain archived values before real billing integration.

### 5.10 Party-specific item price history

Confirmed requirement, also supported by the live reference tooltip: last five sales/purchase prices of the item for the selected party in invoice. The following details are proposed implementation rules, not observed reference behavior:

- Scope lookup by current business, selected party, item and transaction direction. Sales invoices show sales history; a future purchase workflow shows purchase history. Never mix purchase costs into a sales list automatically.
- Show up to five actual historical transaction entries, newest first; fewer than five is valid. Do not invent entries or collapse repeated prices unless requested. Exclude the unsaved current invoice and cancelled/reversed transactions according to future backend policy.
- Proposed history row: transaction date, invoice reference, unit, unit price and explicit tax-inclusive/exclusive context. Use integer paise/domain formatting. Different units or alternate-unit prices must remain labelled, not treated as directly comparable by implicit conversion.
- Changing party/item/business must clear stale history immediately; loading, no-party, no-history and failure states are distinct. A response for an earlier selection must not overwrite the current selection.
- History is read-only reference information. Clicking a historical price must not silently change the current item's price; price application would require a separately agreed interaction.
- Shared history validation/types belong in `@pos/contracts`; shared presentation belongs in `@pos/ui`. Actual backend authorization, queries and any desktop/mobile local history readers remain platform responsibilities. Do not add a speculative API endpoint in this UI-only phase.
- V1 preview includes synthetic history and empty/error examples. Real data integration must enforce tenant/party boundaries and purchase-price access; existing mock roles are not authorization.
- **Open question:** does “in invoice” mean an operator-only panel while creating/editing an invoice, or also history printed/shared with the customer? Until answered, do not put historical purchase/sales prices on the customer-facing document. The operator panel itself belongs in the invoice-entry workflow, which this settings module can configure but does not implement in full.

</details>
