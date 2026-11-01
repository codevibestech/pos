# Invoice Settings — saved investigation

Status: **paused by the user on 2026-10-29, awaiting paid subscription activation;
no Invoice Settings API implemented**. The live UI inventory and bounded
save/restore capture are preserved. See [network findings](network-findings.md)
for requests, subscription failures and verified restoration.
The user is continuing backend work while teammates own Business Settings UI and
integration. Logo/signature media remains dummy until a later AWS S3 task.

## Resume instruction

The user asked to save the current analysis and defer the Invoice Settings module
until they add a paid myBillBook subscription. Do not continue reference writes
or start implementation before the user resumes. After activation, verify actual
plan/role access rather than assuming every feature is included, complete the
remaining evidence below, then implement shared contracts and the backend module.
Reuse the existing captures and verified findings rather than restarting.

## Reusable evidence

The previous Business Settings capture already includes `company_settings.invoice`
inside the reference company's PUT and GET bodies. The redacted derivative and
JSON type inventory are in `../business-settings/evidence/`. Their REA parent is
`ev_c27d938910e39eab3c4fe153cc581fa2a47be41e607e2a132df9e23ff8997c7f`.
This is reuse of historical evidence, not a new live Invoice Settings capture.

Observed keys include `po_number`, `vehicle_number`, `show_item_image`,
`show_free_quantity`, `show_alternate_unit`, `show_company_number`,
`show_purchase_price`, `show_item_description`, `show_previous_balance`,
`show_timestamp_on_voucher`, `show_emptybox_for_signature`, and
`show_emptybox_receiver_signature`.

Nested groups include `source_tax` (TDS/TCS flags), `einvoice_settings` and
`overlay_prefs`. Array fields include `invoice_columns`, `additional_settings`,
`party_additional_settings` and `business_additional_settings`. A separate recorded
GET `/api/web/companies/{businessId}/company_tnc` returns terms entries including
the `sales_invoice` type and `default_tnc`.

These observations establish recorded data structure only. They do not establish
editable UI controls, defaults, allowed enums, server validation, permissions,
save granularity, document effects, taxation behavior or supported document types.
Do not implement tax/financial behavior from flag names.

## Questions for the live pass

1. Inventory the Invoice Settings sections and each editable field, limit and
   conditional branch. Separate document presentation from financial behavior.
2. Record the load calls and a reversible presentation-only test update, then
   restore and verify the original value. Do not change invoice numbering,
   tax calculation modes, financial-year state or actual transaction records.
3. Locate the terms editor, document types, plain-text/formatting rules and
   signature display controls. Keep media upload deferred.
4. Establish what this test account can access; record paywalls rather than
   bypassing them. Role/plan unknowns remain explicit.
5. Define our shared `@pos/contracts` request/response schemas, validators and
   client methods before server adapters. Preserve profile endpoints already
   being integrated by teammates. Use the existing tenant/version/replay/sync
   guarantees for new stored settings; do not create an unrestricted JSON bag.

## Live UI observations — 2026-10-29

The Chrome connection recovered on the user's requested retry. The existing
signed-in tab at `/app/settings/invoice`, displaying app version 9.25.1, was
inspected through browser accessibility/DOM snapshots and a screenshot. These are
UI observations, not new REA network evidence. No credentials were requested.

| Section | Observed controls |
| --- | --- |
| Appearance | Built-in themes, custom theme editor, color selection, theme settings; thermal preferences have a separate link. |
| General preferences | Party balance, free item quantity, item description, alternate unit, company phone, invoice time, price history, auto-apply luxury theme for sharing. |
| Invoice Details | Industry selection; PO number, e-way bill number, vehicle number; existing custom labels; Add Custom Field exposes label and optional default-value inputs. |
| Party Details | Add Custom Field is available; no existing custom fields were displayed in this account. |
| Item Table Columns | Price/Item, Quantity, Batch No., Exp. Date, Mfg Date; Add Custom Column exposes a label input. |
| Miscellaneous | Bank account, payment QR, terms editor with a separate Save button, signature mode, receiver-signature field. |

The terms document selector lists Sales Invoices, Credit Note, Debit Note,
Delivery Challan, Proforma Invoice, Purchase Invoices, Purchase Return,
Quotation / Estimate, Sales Return and Purchase Orders. These are observed labels;
their API enum values have not been captured during this pass. The terms control
is a textbox. Formatting rules and length limits remain unverified.

The signature menu exposes Upload from Desktop and Leave Empty Space. Media
implementation remains deferred under the user's instruction. No upload was made.

Custom invoice-field inputs displayed no HTML `maxlength` attribute. This does
not establish the absence of application/server limits. Opening/cancelling the
empty custom-field editor enabled the main Save Changes button; no Add or Save
button was submitted. The tab was reloaded to discard the inspection drafts;
after the preference controls loaded, Save Changes was disabled again.

### Network follow-up

The subsequent authorized recording captured the load and timestamp display
test. Some dedicated settings/theme calls returned a subscription error, while
a companion company PUT persisted the flag. The original `true` was restored
through the same UI and verified by response, reload and complete GET settings
comparison. Details, ordinal mapping and limitations are in
[network-findings.md](network-findings.md). Do not interpret the expired-plan
dialog as proof that no partial write occurred.

### Remaining evidence

- A fully successful dedicated settings/theme save under an entitled plan.
- Exact control-to-payload mappings, save boundaries, limits, permitted values,
  validation failures, role/plan restrictions and conditional behavior.
- Theme Settings/custom-theme details and preview effects. Displayed sample
  invoice amounts are not evidence of the reference application's tax engine.

No reference settings were saved during the initial read-only UI inventory.
The later timestamp save/restore pass is recorded separately above. The wider
investigation remains incomplete for the explicitly listed unknowns.
