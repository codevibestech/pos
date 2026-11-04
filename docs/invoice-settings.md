# Invoice Settings backend

The backend stores and synchronizes business-scoped invoice preferences. It does
not yet render invoices or implement the dependent invoicing, full bank ledger, printing,
media, price-history or AI services. The reference field mappings below preserve
useful research; all remaining work is in [the single backlog](settings-backlog.md).
This is not a claim of complete myBillBook feature or cross-platform parity.

## Endpoints

| Method and path | Access | Result |
| --- | --- | --- |
| `GET /businesses/invoice-settings/catalogs` | Signed-in account, with or without selected business | POS document/theme/column IDs, limits and capabilities |
| `GET /businesses/current/invoice-settings` | Any active selected-business member | Complete settings and audit metadata |
| `PATCH /businesses/current/invoice-settings` | Selected business; owner | Complete saved settings or the original replay response |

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

| Group under `invoiceSettings.values` | Settings |
| --- | --- |
| `general` | Party balance, free quantity, item description, alternate unit, phone, timestamp, price-history preference, luxury sharing preference, item image, purchase price and image sharing |
| `invoiceDetails` | PO/e-way/vehicle visibility; invoice custom fields |
| `partyDetails` | Party custom fields for invoice presentation |
| `itemTable` | Quantity/rate/batch/expiry/manufacturing column labels, visibility and order; custom columns |
| `appearance` | Nine built-in theme identifiers, sharing theme and dark/light hex colors |
| `terms` | Default text plus independent overrides for all ten document types |
| `signature` | None, empty space or dummy placeholder; receiver signature field |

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
When invoicing is implemented, snapshot the resolved presentation/terms into new
documents according to that module's contract; updating preferences must never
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

| Area / control | Reference evidence and unresolved behavior | Intended repository ownership / current support |
| --- | --- | --- |
| Selected-business settings | Settings are inside accessible-company responses; the selected company was matched by ID and visible name, not list order. | Implemented bounded tenant GET/PATCH, separate from profile PATCH. Never accept a caller-supplied tenant or broad company JSON. |
| Built-in invoice theme | UI: Luxury, Stylish, Advanced GST (Tally), Advanced GST, Billbook, Advanced GST (A5), Billbook (A5), Modern, Simple. Theme-specific output and reference wire codes unverified. | Implemented `appearance.theme` and the nine-entry shared catalog; actual document renderer dependent. |
| Theme colors | Eight swatches visible; dark/light color strings recorded. Exact accepted palette/custom-color rules unverified. | Implemented `appearance.colorDark` / `colorLight`, normalized six-digit hex; actual rendering dependent. |
| Custom theme editor | Visible entry, potentially external editing; its persistence/protocol untested. | Dependent external-theme/editor feature, not a claim that selecting a built-in theme implements custom editing. |
| AI styling | Prompt, image attachment, selector and suggested actions visible. No generation/attachment was submitted. Ordinary Save also called CSS/overlay endpoints. | Dependent AI/CSS pipeline; no generated CSS execution, credits use or media uploads implemented by storing preferences. |
| Show party balance | UI and `show_previous_balance` shape; mapping inferred. | Implemented `general.showPartyBalance`; party-balance computation dependent. |
| Show free quantity | UI and `show_free_quantity` shape; mapping inferred. | Implemented `general.enableFreeQuantity`; stock/free-item domain behavior dependent. |
| Show item description | UI and `show_item_description` shape; mapping inferred. | Implemented `general.showItemDescription`. |
| Show alternate unit | UI and `show_alternate_unit` shape; mapping inferred. | Implemented `general.showAlternateUnit`; unit-conversion domain behavior dependent. |
| Show company phone | UI and `show_company_number` shape; mapping inferred. | Implemented `general.showPhoneNumber`; phone value comes from the existing Business Profile contract. |
| Show time on invoices | UI + isolated write/reload for `show_timestamp_on_voucher`. Historical tooltip says only when invoice date is today; condition not tested. | Implemented `general.showTimestamp`; document-local date/time rendering and conditional rule need explicit verification/adapter work. |
| Price history | UI visible; exact payload mapping, retrieval and pricing behavior unverified. | Implemented `general.enablePriceHistory`; price-history retrieval dependent. Do not equate the control to `show_purchase_price` without evidence. |
| Auto-apply Luxury when sharing | UI visible; exact relationship among `share_theme` and `overlay_prefs` unverified. | Implemented `general.autoApplyLuxuryForSharing` and `appearance.sharingTheme`; reference overlay semantics unverified. |
| Industry | UI control visible in Invoice Details; company `industry_type` also exists. | Reuse existing Business Profile catalog/value/update API. Do not create a second independent industry value. |
| PO number | UI + boolean `po_number`; isolated save not tested. | Implemented `invoiceDetails.showPoNumber`; actual invoice value belongs to the invoice module. |
| E-way bill number | UI + boolean `eway_bill_number`; isolated save not tested. | Implemented `invoiceDetails.showEwayBillNumber`; government e-way generation/integration dependent. |
| Vehicle number | UI + boolean `vehicle_number`; isolated save not tested. | Implemented `invoiceDetails.showVehicleNumber`. |
| Invoice custom fields | Label and optional default-value editor visible. No HTML maxlength; Add/Save not submitted. Historical entries have `{key:string,value:boolean,default:string}`; exact label/enable mapping, limits, duplication, removal, ordering and requiredness unverified. | Implemented `invoiceDetails.customFields`: UUID, label, defaultValue and visible (default true); per-invoice values/snapshots dependent. Limits are project policy. |
| Party custom fields | Separate custom-field section visible; captured `party_additional_settings` is empty. Add/Save not submitted. | Implemented `partyDetails.customFields` with the same shared definition; party records and invoice snapshots dependent. |
| Business custom fields | `business_additional_settings` array shape; no nonempty entry was captured here. | Existing Business Profile `customFields` owns business metadata. Reference shape/mapping unverified; do not duplicate values in invoice settings. |
| Price/Item and Quantity columns | UI visible. Save normalized `[]` into `{key:"qty",value:true,default:"qty"}` and corresponding `rate` entry. | Implemented `itemTable.columns`: each built-in key exactly once, editable label/visible, array order preserved. Reference label/edit/order rules need verification. |
| Batch No., Exp. Date, Mfg Date columns | UI visible; exact reference column keys and effects unverified. | Implemented the `batch-number`, `expiry-date`, `manufacturing-date` column preferences; actual data dependent on item/inventory/invoice modules. |
| Add Custom Column | Label editor visible; addition/persistence/maximum count/order untested. | Implemented `itemTable.customColumns` with UUID, label, defaultValue and visible; per-line data and rendering dependent. |
| Bank account selection | UI visible; `display_bank_account` recorded as string. Source enum/ID semantics unverified. | Implemented independent bankAccountId with active tenant ownership and details required; reference save mapping remains unverified. |
| Payment QR selection | UI visible; `display_qr_code_bank_account_id` recorded as string; UI requires a bank account with UPI to add QR. | Implemented tenant-owned paymentQrBankAccountId requiring UPI and local static SVG QR; actual invoice rendering/payment verification remain separate. |
| Terms document selector | Ten UI labels listed below; complete reference wire enum unknown. | Implemented ten shared document IDs and `terms.documents` overrides. |
| Terms editor and Save | Plain textarea with HTML maxlength 500 and separate Save button. The initial empty list coincided with a blank editor and default text in the preview. Saving then clearing `sales_invoice` retained an empty record; editor blank and Save disabled were verified. The final preview pane was entirely blank, so effective rendering/fallback remains unverified. Other document writes, whitespace and server limits untested. | Implemented `terms.defaultText` plus nullable per-document overrides, ≤500 characters. By POS design, null inherits the default and empty string resolves to no terms; this is not claimed reference rendering parity. Default text is initially empty by POS policy. No HTML/CSS parsing. |
| Signature upload | Upload from Desktop visible; UI advertises PNG/JPEG, ≤3 MB and dimensions over 300 × 300. No upload was tested. | Dummy media only under standing user instruction. S3/storage, file validation and upload endpoints deferred. |
| Leave empty signature space | UI visible; `show_emptybox_for_signature` boolean shape. | Implemented `signature.mode` (`none`, `empty-space`, `placeholder`); document rendering dependent. |
| Receiver signature | UI visible; `show_emptybox_receiver_signature` boolean shape. | Implemented `signature.showReceiverSignature`; rendering dependent. |
| Save Changes | One save triggers dedicated settings PUT, CSS POST, overlay PUT and broad company PUT; all were 200 in the premium timestamp test. | Implemented bounded mutation is atomic with version/replay/sync. Do not copy the reference's broad multi-request write pattern. |
| Unsaved drafts | Opening/cancelling an empty custom field enabled Save; reload discarded drafts. Print tab switch also dirtied its form. | UI draft management belongs to client adapters; no backend mutation until explicit client PATCH. |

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

| Reference key / recorded type | Reference interpretation / boundary | POS setting or current support |
| --- | --- | --- |
| `po_number`: boolean | Invoice-field visibility: PO number. | Implemented `invoiceDetails.showPoNumber`; mapping inferred from UI/shape. |
| `source_tax`: object; `tcs_enable`, `tds_enable`: booleans | Tax withholding/collection behavior cannot be inferred from flags. | Dependent taxation module; not ordinary display settings. |
| `share_theme`: string | Sharing theme selection; `theme_luxury` observed in the private baseline; full enum unknown. | Implemented `appearance.sharingTheme` with the nine POS theme IDs; complete reference enum unverified. |
| `invoice_theme`: string | Built-in invoice theme; `theme_luxury` observed in the private baseline; other theme codes unknown. | Implemented `appearance.theme` with the nine POS theme IDs; renderer dependent. |
| `overlay_prefs`: object; `auto_apply_deselected`, `expiry_overlay_selected`, `non_expiry_overlay_selected`: strings | Overlay selection/automatic application is not established by its key names. | Reference overlay state unverified and unsupported; `general.autoApplyLuxuryForSharing` is an explicit POS preference, not a reproduction of all overlay semantics. |
| `vehicle_number`: boolean | Invoice-field visibility: vehicle number. | Implemented `invoiceDetails.showVehicleNumber`; mapping inferred from UI/shape. |
| `add_kerela_cess`: boolean | Reference key uses this exact spelling; cess calculation/law is outside this capture. | Dependent tax module; no behavior from names. |
| `invoice_columns`: array | Premium baseline empty; after save contains `key` string, `value` boolean, `default` string. Only `qty`/`rate` literals retained. Historical five-entry sample has this shape for two entries and `{key:string,value:boolean}` for three others. | Implemented `itemTable.columns` and `itemTable.customColumns` with explicit defaults and array order. Complete reference keys/labels/order/limits unverified. |
| `show_item_image`: boolean | Shape only; not isolated as an editable control in the saved UI inventory. | Implemented `general.showItemImage`; media/renderer dependent; reference UI mapping unverified. |
| `eway_bill_number`: boolean | Invoice-field visibility: e-way bill number. | Implemented `invoiceDetails.showEwayBillNumber`; e-way service dependent. |
| `foreign_currency`: boolean | Foreign-currency behavior and amounts require separate design. | Dependent financial module; do not implement from flag. |
| `einvoice_settings`: object; `einvoice`, `show_qrn_irn`, `export_details`, `reverse_charge`, `ecommerce_gstin`: booleans | E-invoice registration, signed QR/IRN, export/reverse-charge/e-commerce workflows are separate capabilities. | Dependent financial/government integration; no claimed implementation. |
| `tcs_applicable_at`: string | Tax applicability enum unknown. | Dependent taxation module. |
| `gsp_register_gstin`: string | Government-service-provider registration metadata. | Dependent integration; not a freely editable display string. |
| `show_free_quantity`: boolean | General display preference. | Implemented `general.enableFreeQuantity`; quantity accounting dependent. |
| `additional_settings`: array | Premium sample empty; historical sample has six entries of `{key:string,value:boolean,default:string}`. Likely invoice custom fields based on UI, but precise key/label/enable/default semantics not isolated. | Implemented `invoiceDetails.customFields` with POS UUID/label/defaultValue/visible schema and documented limits; exact reference transport semantics unverified. |
| `eway_gsp_registered`: boolean | Registration state with external provider. | Dependent integration; not a client assertion. |
| `is_advanced_invoice`: boolean | Shape only; relation to theme/feature mode unknown. | Unverified; do not expose an unexplained flag. |
| `show_alternate_unit`: boolean | General display preference. | Implemented `general.showAlternateUnit`; conversions dependent. |
| `show_company_number`: boolean | Show company phone; value remains Business Profile data. | Implemented `general.showPhoneNumber`; underlying phone comes from Business Profile. |
| `show_purchase_price`: boolean | Shape only; relationship to price-history control unverified. | Implemented separate `general.showPurchasePrice`; actual purchase-cost data/authorization dependent. Not treated as price history. |
| `display_bank_account`: string | Reference selection semantics/enum unknown. | Implemented POS bankAccountId UUID/null with tenant/active/details validation. |
| `new_calculation_used`: boolean | Internal financial-calculation mode; semantics unknown. | Dependent financial migration/design; never reproduce from a flag. |
| `share_image_whatsapp`: boolean | Shape suggests image sharing; delivery protocol/meaning unverified. | Implemented `general.shareAsImage`; actual WhatsApp/image sharing dependent; exact reference behavior unverified. |
| `show_item_description`: boolean | General display preference. | Implemented `general.showItemDescription`. |
| `show_previous_balance`: boolean | General display preference. | Implemented `general.showPartyBalance`; balance derivation dependent. |
| `invoice_theme_color_dark`: string | Sample `#CD9D23`; reference accepted range/catalog unknown. | Implemented `appearance.colorDark`, normalized six-digit hex. |
| `invoice_theme_color_light`: string | Sample `#F1E7CF`; reference accepted range/catalog unknown. | Implemented `appearance.colorLight`, normalized six-digit hex. |
| `party_additional_settings`: array | Empty sample; separate Party Details custom-field UI. | Implemented `partyDetails.customFields`; actual party data dependent; nonempty reference wire shape unverified. |
| `serialisation_description`: string | Shape only; relation to item serial-number description unverified. | Dependent serialization module / further investigation. |
| `show_timestamp_on_voucher`: boolean | Show time control; false → true → false persisted/reloaded. | Implemented `general.showTimestamp`; strongest verified reference control mapping; renderer dependent. |
| `show_emptybox_for_signature`: boolean | Empty seller-signature box display. | Implemented `signature.mode` with `empty-space` option; actual signature media deferred. |
| `business_additional_settings`: array | Empty sample; mapping to existing business custom fields not established. | Reuse Business Profile for owned business metadata; reference mapping unverified. |
| `invoice_level_discount_applied`: boolean | Invoice-discount calculation behavior. | Dependent domain/invoice module. |
| `display_qr_code_bank_account_id`: string | Payment-QR bank linkage; upstream identifier semantics unverified. | Implemented POS paymentQrBankAccountId UUID/null with tenant/active/UPI validation; local QR generation available. |
| `foreign_currency_conversion_rate`: string | Currency conversion/calculation rules unknown. | Dependent financial module; never use floating point. |
| `show_emptybox_receiver_signature`: boolean | Receiver-signature box display. | Implemented `signature.showReceiverSignature`; renderer dependent. |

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
