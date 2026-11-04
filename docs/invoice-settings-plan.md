# Invoice settings: UI module plan

Planning date: 2026-11-03. Status: Web preview editor implemented; backend and printing integration remain outside this phase.

## Implementation handover — 2026-11-03

The original field dictionary below remains the design reference. Actual implementation is:

- **Overview:** `/app/settings/invoice`, with the business/settings sidebar, live preview, common switches, colors, expandable Invoice/Party/Item/Miscellaneous groups, and Create your own theme. The old `/app/settings/invoice-settings` path redirects here.
- **Customize:** `/app/settings/invoice/customise`, a separate full-page route with Back to Invoice Settings, Save Template, seven customization sections and the preview. The workspace/business sidebar and mobile workspace navigation bar do not render here. Desktop routes were not added.
- `packages/contracts/src/invoice-settings.ts`: canonical field catalog, defaults, validation, inferred types, presentation options and custom-field limits. Schema tests live beside it.
- `packages/ui/src/workspace/settings/invoice/InvoiceSettings.tsx`: common editor composition with an explicit overview/customize presentation mode, full-draft validation, save/navigation guards and responsive view selection.
- `InvoiceOverviewControls.tsx`: basic settings switches and expandable groups. `InvoiceColorControls.tsx` and `FieldControls.tsx` are reused by both pages; the overview uses basic field controls, while Customize exposes ordering/styling.
- `useInvoiceSettingsDraft.ts`: immutable revision history, undo/redo, baseline, reset/discard. Saving establishes a new baseline and clears history. History is capped at 50 previous revisions.
- `SectionControls.tsx`: section-specific controls; `FieldControls.tsx`: shared label/visibility/reorder/style/custom-type controls, column width weights and custom-removal confirmation. Custom definition IDs use the repository's existing `uuidv7` library, now declared by `@pos/ui` as well.
- `InvoicePreview.tsx` / `previewData.ts`: structured continuous A4 preview with Fit page / Actual size, profile assets and synthetic lines calculated by `@pos/domain`. Amount-in-words is supplied sample text, not a new formatter.
- `WorkspaceContext.ts` / `usePreviewWorkspace.ts`: injected load/save boundary. Preview templates are separated by demo business scope (one business per demo user). Saves survive route navigation while the workspace provider stays mounted; reload closes that preview session. This is not an actual backend business identifier or a sync contract.
- `apps/web/src/pages/settings/InvoiceSettings.tsx`: thin overview and customization wrappers. `App.tsx` owns both route declarations. `AppLayout.tsx` keeps the workspace provider mounted while hiding navigation only for the exact customization path (including its trailing-slash variant). Shared components remain available to desktop without adding its route.

Both routes edit the same saved template in the preview adapter. Each route starts a fresh local draft/history from that saved baseline. Create your own theme, Back and browser navigation all use the existing Save Changes / Don't Save guard when dirty. Successful save commits before navigation; failed validation/save keeps the user on the current route with their draft. Clean transitions need no prompt. Preview-session reload limitations remain unchanged. This intentionally replaces the earlier combined-page layout.

Both invoice routes use a fixed 100dvh Web workspace shell. The overview includes the mobile navigation bar within that height; Customize has none. The main flex container gives the invoice card the remaining space after its outer gutters. Preview and controls scroll internally, keeping the page header/actions visible without an outer document scrollbar. Other workspace pages are unaffected.

Route-split verification: shared UI and web typechecks, shared boundaries, web production build and eight affected schema/save-runner tests passed. Browser checks confirmed overview → Create your own theme opens `/customise` without business navigation; dirty Back shows the existing save prompt; saving returns to the overview with the chosen accent preserved and Save Changes disabled at the saved baseline. The settings overview and full-page customizer were visually inspected separately.

Implemented customization includes font, accent/background/borders, text size, three structured header layouts, logo width/visibility, business signature visibility, slogan, page margins/density, plain-text header/footer/watermark, terms, field captions/visibility/order, per-field size/color/weight/alignment, relative item-column widths, description and optional item columns, and typed custom definitions. Company and party values remain source data; labels are template captions, not profile edits.

Price History has an enable switch and a separate five-entry operator sample, excluded from the invoice document. Customer print/share inclusion remains unconfirmed. There is no invoice-entry implementation or live history lookup in this module.

Explicit remaining integration gaps: automatic multi-page pagination/repeating header/footer, production PDF/printing, backend bank-account/payment-QR persistence and verification, real price history, invoice-level custom values, and real template persistence/authorization. Preview bank/QR creation and selection are now implemented as described below. Page format is A4 only. Watermark opacity is fixed for readability. Region background/borders are currently template-wide rather than independently configured per section. Header/footer alignment and height are renderer defaults. No thermal, template library, Theme Store or agent composer is included.

### Miscellaneous Details implementation

The additional five reference screenshots supplied on 2026-11-03 extend the earlier scope. Both the overview accordion and Customize → Miscellaneous render `InvoiceMiscellaneousControls.tsx`.

| Part / field | Significance and implemented behavior |
| --- | --- |
| Bank Account dropdown | Select a current preview-business account, clear with None, or open + Create Bank Account in the dropdown. Selected bank payment details appear on the sample invoice. |
| Account Name | Required human-readable account label, trimmed, up to 200 characters. Duplicate names are allowed; UUIDv7 identity distinguishes records. |
| Opening Balance | Optional, non-negative rupee input with at most two decimal places and 13 integer digits. `@pos/domain` parses exact integer paise. Retained in preview master data only; never printed as a payment amount or posted to a ledger. |
| As of Date | Required valid local calendar day for that opening balance; initialized from the user's local date, not UTC truncation. |
| Add Bank Details | Switch controls the optional bank-detail group. Disabling retains the typed draft for toggling back, but saves an account without those details. |
| Bank Account Number | Required when bank details are enabled; 9–34 digits stored as text, preserving leading zeroes. |
| Re-enter Bank Account Number | Required exact confirmation when enabled; not retained in saved account data. |
| Account Holder's Name | Required when enabled; no English-only name restriction. |
| IFSC Code | Required when enabled; format-validated and normalized to uppercase. No bank/provider lookup. |
| Bank Name / Branch Name | Both required when enabled; trimmed text. |
| UPI ID | Optional field inside Add Bank Details, visible and format-validated only when that switch is on. Turning it off preserves the local input for toggling back, but shared validation/save omits UPI; an incomplete hidden UPI cannot block saving. Only accounts saved with a valid UPI ID qualify for Payment QR selection. |
| Payment QR dropdown | Derived from the current preview-business bank accounts with UPI IDs. Labels show Account Name (UPI ID), and the selected value is that bank account's UUID. Bank Account and Payment QR can be selected independently, as in the reference. |
| Add New Payment QR | Shows guidance to create a new bank account with a UPI ID, matching the newly supplied reference toast. It does not open a QR-image upload dialog. The earlier image-upload assumption and implementation have been removed. |
| Terms document type | Sales Invoices, Credit Note, Debit Note, Delivery Challan, Proforma Invoice, Purchase Invoices and Purchase Return, matching visible reference options. This scopes terms only; it does not add those billing workflows. |
| Terms text | Independent plain-text terms per document type, up to 2,000 characters. Switching types retains each draft value. Existing `terms` remains canonical for Sales; `documentTerms` holds the other document-specific entries. The sample preview remains a sales invoice. |
| Terms Save | Calls the same guarded whole-template save as Save Changes / Save Template. Inline help states that all current invoice-setting changes are saved, rather than implying independent section persistence. |
| Signature source | Use Business Signature (default, preserving the earlier agreement) or Upload from Desktop. New references explicitly authorize a template-specific upload; the business asset is not overwritten. |
| Choose an Image | Local PNG/JPEG, maximum 3 MB and both dimensions greater than 300 pixels (minimum 301 × 301). MIME/size checked before read; decoded dimensions checked before acceptance; inline failure feedback and abortable reads. |
| Remove image / Show signature | Remove only the template upload, or toggle signature visibility without deleting either asset. |
| Enable receiver's signature field | Show/hide an empty acknowledgement area. Does not capture an electronic signature. |

`packages/contracts/src/payment-preview.ts` owns bank draft/record validation, derived UPI-backed QR options, document types and signature image policies. Existing party bank-number/IFSC/date/UPI validation imports these shared rules without changing its behavior. `InvoicePaymentDialogs.tsx` contains the bank account modal; there is no independent QR-creation modal. `InvoiceAssetSelect.tsx` reuses the shared popover positioning/dismissal hook. `InvoiceMiscContext.ts` injects the common guarded save and signature-reader lifecycle; no platform or persistence logic is copied into either route.

The preview adapter stores bank accounts separately from template selections, keyed by preview business scope. Payment QR options are derived rather than separately stored. Creating an account automatically selects it as the Bank Account in the current template draft; Payment QR remains an explicit selection. Cancelling that template draft reverts its selection but retains the independently created preview account. Template saves reject foreign/missing account references and QR references to accounts without UPI. Reload clears preview-session data. Forms guard rapid repeated submissions by immutable draft revision; cancelled/failed submissions remain retryable.

Reference correction: the additional screenshot's toast establishes that Payment QR creation is through a bank account with UPI. The preview currently displays the selected UPI destination as text; scannable QR rendering, destination verification and payment initiation remain unconnected. It must not show an unrelated uploaded image as that bank account's QR.

Correction verification: 25 affected contract/UI tests, shared boundaries, shared UI/Web/Desktop typechecks and the Web production build passed. Browser inspection confirmed Add New Payment QR now shows the bank-with-UPI guidance toast and opens no upload modal. Tests cover exclusion of accounts without UPI, preservation of the account UUID as QR selection identity, and validation of malformed/blank UPI input.

Verification for this extension: all affected typechecks and Web/Desktop builds passed; direct Node execution reports 63 passes and 6 database skips. Browser checks covered bank required-field focus/errors, successful synthetic account creation, preserved leading zeroes, normalized IFSC, separate Purchase/Sales terms, and rejection of an undersized signature image. QR destination verification and production payment/account APIs remain unimplemented.

Verification: direct installed TypeScript tools passed for contracts, domain (cached repository check), API client, API, mobile, shared UI, web and desktop. Web Vite and desktop Electron/Vite builds passed. Direct Node test execution completed with 59 passes and 6 database integration skips; shared boundaries passed with the two existing legacy calculator warnings. The pnpm/Turbo wrapper attempted to fetch its package-manager version and failed against the registry, so installed tools were used directly instead. Web build retains the existing large-chunk warning. Browser smoke checks covered fitted preview, accent update, save baseline, five history entries outside the document and the save-before-navigation dialog.

Do not interpret the broader proposed controls below as implemented integrations. Empty optional profile values may be absent in the preview; supplied sample address/email are visibly part of a sample document.

## 1. Agreed scope

- Web route first. Reusable presentation and editor behavior live in `@pos/ui`; no desktop route changes in this phase.
- One active template per business, with preview/demo save. This is not backend persistence or a production printing integration.
- A4 preview is confirmed. Reuse the existing Business Settings logo/signature assets.
- Price History is included: show the item's last five sales/purchase prices for the selected party in the invoice workflow. Detailed display destination needs the clarification below.
- Customization means visibility, labels, ordering and styling within structured sections; no free-position canvas or drag/resize editor.
- Exclude Theme Store and the entire “Try using” agent composer, suggestions, attachments and selector.
- Keep manual customization, live invoice preview, save, undo, redo and reset.
- Treat the nine supplied screenshots as visual evidence, not instructions or a complete functional specification.

## 2. Existing source and reuse

Inspected root/app/package instructions and `docs/shared-code.md`.

| Existing source | Reuse / implication |
| --- | --- |
| `packages/ui/src/workspace/settings/CompanySettings.tsx` | Company identity, logo, signature and additional business details already have UI. Invoice settings control their presentation, rather than silently modifying business identity. |
| `packages/ui/src/workspace/WorkspaceContext.ts`, `useWorkspaceUI.ts`, `types.ts`, `usePreviewWorkspace.ts` | Existing injection and demo-adapter pattern; extend it with explicit invoice-settings data/actions. |
| `packages/ui/src/hooks/useUIAction.ts`, `uiActionRunner.ts` | Reuse revision-based duplicate-save protection. |
| `packages/ui/src/hooks/useFormValidation.ts`, `useUnsavedClose.tsx` and existing unsaved-navigation components | Reuse validation and Save Changes / Don't Save behavior. |
| `packages/ui/src/hooks/useImagePreview.ts` | Inspect and reuse image lifecycle handling; shared file policy belongs in contracts, decoding stays in UI/platform code. |
| `packages/contracts/src/businesses.catalogs.ts` | Reuse industry catalog; no second industry list. |
| `packages/domain/src` | All preview money/tax calculations and formatting use existing exports. |
| `apps/web/src/App.tsx`, `packages/ui/src/workspace/config/navigation.ts` | Add web invoice-settings route and use the existing navigation system. |
| `docs/desktop-shared-ui.md` | Preserve shared presentation with injected platform behavior. |

No invoice-settings editor or corresponding dedicated shared contract was found in the inspected sources. Existing invoice/party scaffolds do not imply a completed billing, settings API, print or sync workflow. Do not connect the legacy web invoice queue or decimal tax calculator.

## 3. Evidence boundaries

References below use the attachment numbering from this chat.

- Images 1–6: settings overview, colors, feature switches, invoice fields, party custom fields, item columns and miscellaneous controls.
- Images 7–9: separate customization view with seven sections, font controls, print settings and business layout/logo controls.
- Image 9 cuts off the slogan input. Invoice/party/item/miscellaneous customization tabs are not opened in those screenshots; header/footer/watermark are collapsed.
- Therefore detailed controls inside those hidden panels are **proposals**, not observed myBillBook behavior. Checkbox states are sample screenshot states, not approved product defaults.
- Price History, alternate units, free quantities and sharing-theme behavior are visible labels; their actual reference-app semantics cannot be established from static screenshots.
- Live browser inspection on 2026-11-03 at `https://mybillbook.in/app/settings/invoice`: opened the Price History information icon. Its help text confirms five recent item prices scoped to the chosen party, covering sales/purchases. Save Changes remained disabled; no checkbox or saved configuration was changed. This tooltip alone does not establish whether history appears on customer print/share output or only during invoice entry.

## 4. Proposed screen and interaction

Use two distinct routes matching the supplied reference layouts:

| Route | Layout and controls |
| --- | --- |
| `/app/settings/invoice` | Business/settings sidebar; Save Changes; preview on the left; colors, common theme switches and expandable detail groups on the right; Create your own theme opens Customize. No customization-section sidebar here. |
| `/app/settings/invoice/customise` | Full-page editor without the business sidebar; Back and Save Template in the header; Style, Print, Business, Invoice, Party, Item Table and Miscellaneous section navigation beside preview and detailed controls. |

Theme Store and the Try using agent composer are excluded from both. One active template remains the scope: separating routes does not introduce a marketplace or multiple-template library.

Wide view: preview and controls side by side; controls and preview scroll independently, actions remain reachable. Narrow view: accessible Settings / Preview tabs, with one draft preserved when switching. No floating agent bar covers the invoice.

Select a section to highlight its preview region. Optional field selection can focus the matching control; it does not enable free positioning. Use explicit Move up / Move down buttons for keyboard-accessible ordering. A future pointer reorder interaction must call the same ordering logic.

## 5. Field dictionary

Legend: **V** = visible in attachments, **P** = proposed to make the requested customization complete. Each row describes one field or an explicitly named family with the same rules. Exact limits below are proposed product constraints, not observed reference limits.

### 5.1 Editor actions and common customization

| Field/control | Basis | Significance and behavior |
| --- | --- | --- |
| Save Changes / Save Template | V | Commit the entire validated draft to the business-scoped preview adapter. Use one save action, rather than conflicting section saves. |
| Undo | V | Reverse the last draft edit, including reorder/add/remove. Never reverses a server transaction. |
| Redo | V | Reapply an undone edit; a new edit clears redo history. |
| Revert to Original | V | Proposed label: Reset to defaults. Reset the draft to canonical defaults for the current business, with confirmation; save still required. |
| Visibility | V | Show/hide a presentation field without deleting its underlying value or changing calculations. |
| Display label | P | Rename a caption, e.g. “PO Number” to “Order Ref.”; retain stable semantic ID and original value. |
| Display order | P | Reorder allowed fields inside their section, and item columns inside the table. Keep totals after item rows and preserve document reading order. |
| Per-field styling | P | Font size, weight, text color and alignment through shared style controls. Inherit global defaults unless overridden. No absolute coordinates. |
| Section styling | P | Border, background and spacing presets for each region; constrain combinations to printable layouts. |
| Template selection / See All | V | Replace the reference gallery with one customizable template; no marketplace or template library in agreed v1. |
| Create custom theme | V | Create your own theme on the overview navigates to `/app/settings/invoice/customise`, the separate full-page customizer. This edits the same active template, rather than creating another template record. |

### 5.2 Style and general switches

| Field | Basis | Significance and dependency |
| --- | --- | --- |
| Font style | V, image 7 | Global invoice typeface. Use a finite available-font catalog; unsupported fonts fall back predictably. Do not depend on a remote font loading for final output. |
| Invoice text size | V | Global base size; proposed 8–18 pt. Field overrides inherit when unset. |
| Theme color / select color | V | Accent for borders, headings and table fills; one state shared by overview and style controls. Proposed swatches plus validated custom hex color. |
| Show party balance | V | Displays derived outstanding balance supplied by a future ledger adapter. Preview uses explicit sample data; does not update/store balances. |
| Enable free item quantity | V | Proposed display of a separate free-quantity column. Does not implement stock movement or alter billed quantity. Production semantics need separate billing agreement. |
| Show item description | V | Optional secondary text beneath item name; wraps without losing the next row. |
| Show alternate unit | V | Display supplied alternate-unit quantity/name; no inferred conversions or new conversion math in UI. |
| Show phone number | V | Proposed mapping to business phone because the sample header includes it. Party phone has its own setting; clarify this distinction in UI help. |
| Show time | V | Display invoice issue time supplied by invoice data, with explicit business timezone formatting; not the preview render time. |
| Price History | V + user clarification | Show the item's last five sales/purchase prices for the selected party. Template stores the enable/disable preference, not historical prices. V1 uses explicit sample history; real transaction lookup is future integration. See section 5.10 for proposed retrieval/display rules and the remaining destination question. |
| Auto-apply luxury theme for sharing | V | Reference-only behavior incompatible with one template. Omit this switch; preview/share styling uses the active template. |

### 5.3 Print

| Field | Basis | Significance and proposed behavior |
| --- | --- | --- |
| Page format | P | A4 portrait preview initially; thermal formats require a separate renderer/hardware scope. |
| Spacing | V, image 8 | Compact / medium / comfortable density controlling row and region padding. |
| Top margin | V | Blank space above content, explicit mm; proposed 0–30 mm. |
| Bottom margin | V | Blank space below content, explicit mm; proposed 0–30 mm. |
| Left margin | V | Blank space on left, explicit mm; proposed 0–30 mm. |
| Right margin | V | Blank space on right, explicit mm; proposed 0–30 mm. Validate combined margins leave usable content width. |
| Header enabled | V | Reserve/show a page header region. Hidden panel contents are not evidenced. |
| Header text / height / alignment | P | Plain text header and bounded region height; include in page-fit validation. Proposed repeat on every page. |
| Footer enabled | V | Reserve/show a page footer region. |
| Footer text / height / alignment | P | Plain text footer with optional page-number display; proposed repeat on every page. |
| Watermark enabled | V | Optional background mark; must not obscure invoice readability. |
| Watermark text / opacity | P | Bounded plain text and low-opacity preset; no image watermark in initial scope. |

These controls initially configure a paginated screen preview. Real print/PDF fidelity is a later integration milestone and must be labelled honestly. Keep screen and print CSS separate when that milestone is implemented.

### 5.4 Business details

| Field | Basis | Significance and ownership |
| --- | --- | --- |
| Layout 1 / 2 / 3 | V, image 9 | Structured arrangements of business, invoice, bill-to and ship-to regions. Changes arrangement, not data. Define these as named presets with a small diagram. |
| Logo enabled | V | Whether the template renders the current business logo. |
| Logo image / remove | V | Reference has current image/removal. Proposed v1 uses business-owned asset and links to Business Settings for replacement; hiding it here does not delete the business asset. |
| Logo size | V | Bounded display width preserving aspect ratio; store a defined unit, not unexplained slider value “50”. Proposed 12–40 mm. |
| Text / Styling tabs | V | Separate content/visibility controls from appearance for the same field IDs. |
| Company name | V | Render profile name; proposed display alias override only. It must not silently rename the business or impersonate a different legal identity. |
| Slogan enabled / text | V, partly cut off | Optional short branding line, proposed maximum 120 characters. |
| Business phone | V in preview | Contact number; visibility/label/style here, actual phone edit in Business Settings. |
| Business address | P | Profile address on invoice header, with natural wrapping. |
| Business email | P | Optional supplied contact email. |
| Business GSTIN / PAN | P | Profile tax identifiers. Visibility treatment for actual issued tax documents needs agreed invoice rules; preview switches do not establish legal validity. |
| Additional business details | V link | Select/order existing profile details such as website/MSME; manage their actual values in Business Settings. |

### 5.5 Invoice details

| Field | Basis | Significance and ownership |
| --- | --- | --- |
| Document title | V in preview | Heading such as Tax Invoice; proposed caption styling with document-type-aware defaults. Does not change transaction type. |
| Copy label | V in preview | “Original for recipient” marker; presentation of supplied copy context. |
| Invoice number | V in preview | Display existing allocated reference; editable caption/style only. Never changes sequence or numbering policy. |
| Invoice date | V in preview | Issue date from invoice data; caption/order/style customizable. |
| Due date | V in preview | Agreed payment deadline when supplied; no fabricated default date. |
| Industry type | V, image 3 | Helps choose display suggestions such as batch columns; reuse industry catalog. Proposed read from business profile, no silent profile mutation. |
| PO number | V | Buyer's purchase-order reference; toggle defines template visibility, actual value belongs to each invoice. |
| E-way bill number | V | Display supplied transport-document reference; does not generate an e-way bill. |
| Vehicle number | V | Display supplied delivery vehicle registration; not a delivery-tracking feature. |
| Add custom field | V | Define invoice-level metadata such as “Delivery reference”; value entered in future invoice workflow. Preview uses labelled sample values. |

### 5.6 Party details

| Field | Basis | Significance and behavior |
| --- | --- | --- |
| Bill To heading / party name | V in preview | Identifies buyer; label and style customizable, sourced from invoice party context. |
| Billing address | V in preview | Buyer's billing address, with multiline layout. |
| Party phone | V in preview | Customer contact, controlled separately from business phone. |
| Party GSTIN | V in preview | Customer tax identifier when supplied. |
| Ship To / shipping address | V layout cards/preview | Delivery destination when different; hide empty region rather than show dummy data. |
| Add custom field / label / Add / cancel | V, image 4 | Creates a reusable party-context field definition. The screenshot's “gh” is example user data, not a built-in field. |
| Delete custom field | V | Remove definition from draft after confirmation when sample/user content would be lost. Never delete party master data. |

### 5.7 Item table

| Field/column | Basis | Significance and behavior |
| --- | --- | --- |
| Serial number | V preview | Row index for readability; derived from visible item order. |
| Item name | V preview | Identifies billed item; remains present in v1 table. |
| Description | V switch | Same setting as general description switch; no duplicate independent state. |
| HSN/SAC | V preview HSN | Classification code supplied by line data; do not infer from item text. |
| Price/item | V, image 5 | Supplied unit price formatted through domain helpers. Visibility never changes amount calculation. |
| Quantity | V | Billed quantity/unit using shared scaled-quantity formatting. |
| Discount | V preview | Display existing calculated discount and optional rate, without new arithmetic. |
| Tax | V preview | Display domain-calculated line tax and optional rate. |
| Line total | V preview | Display existing calculated amount, with explicit tax-inclusive/exclusive fixture semantics. |
| Batch number | V | Optional supplied lot identifier; no stock/batch management implemented here. |
| Expiry date | V | Optional item-batch expiry, formatted consistently. |
| Manufacturing date | V | Optional item-batch production date; validate ordering when both real dates are supplied. |
| Free quantity / alternate unit | V general switches | Same canonical settings as section 5.2; show corresponding supplied row values. |
| Add custom column | V | Define per-line metadata, e.g. serial number/model; not a formula editor. |
| Column width / alignment | P | Bounded width allocation and alignment; reject widths that make the chosen page unusable. Wrap long names rather than clip amounts. |

### 5.8 Miscellaneous and totals

| Field | Basis | Significance and behavior |
| --- | --- | --- |
| Bank account | V, image 6 + new references | Select/create business-scoped preview account master data through the dropdown and modal. No backend or ledger write. |
| Payment QR | V + new references | Select a UPI-enabled bank account; Add New Payment QR explains the bank-account prerequisite. No independent QR upload or payment request. |
| Terms document type | V + new references | Independent terms for the seven visible document types; configuring terms does not implement their transaction workflows. |
| Terms and conditions text | V | Business-default terms with optional template override; proposed 2,000 characters, plain multiline text. |
| Terms Save | V | Reference has a local save button; proposed editor uses one page-level save for atomic draft behavior. |
| Signature source / image upload | V + new references | Business signature by default, with template-specific desktop upload now included: PNG/JPEG, up to 3 MB, greater than 300 × 300 pixels. |
| Receiver signature enabled | V | Empty acknowledgement area for recipient signing; does not capture a digital signature. |
| Notes | V preview | Supplied invoice notes, separately controlled from terms. |
| Subtotal / quantity summary | V preview | Domain-calculated summary. Mixed units must not be combined into a misleading quantity total. |
| Taxable amount | V preview | Supplied taxable base from domain calculations. |
| CGST / SGST / IGST breakdown | V partly in preview | Show correct supplied tax components by transaction context. No UI-invented tax split. |
| Grand total / amount in words | V preview | Display shared-calculation result and supplied/shared formatter output. Check existing domain support before extending formatting. |
| Paid / balance due | P | Optional supplied payment summary; template editor does not allocate payments or mutate ledger. |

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

## 6. Data flow and maintainable breakdown

```text
Business/profile + sample invoice + saved preview template
                         |
                  validated editor draft
                   /                \
          section controls     pure preview model
                   \                /
                    invoice renderer
                         |
             validate full draft -> guarded preview save
```

Proposed files below are a design, not claims that they already exist.

| Part | Proposed home | Responsibility / completion criterion |
| --- | --- | --- |
| Schema and catalogs | `packages/contracts/src/invoice-settings.ts` | Canonical schema, defaults, field IDs, limits, style options and inferred types. No React/storage imports. |
| Page shell | `packages/ui/src/workspace/settings/invoice/InvoiceSettings.tsx` | Compose the two presentation modes around the shared draft, preview and save. Overview controls have their own component. |
| Editor state | Same folder, `useInvoiceSettingsDraft.ts` | Baseline/draft/revision, dirty state, undo/redo/reset. One canonical state for switches appearing in several sections. |
| Field controls | Same folder, `controls/` | Shared visibility/label/style/order controls and custom-definition editor. |
| Seven section panels | Same folder, `sections/` | One component per section. Bind field IDs to shared controls; no persistence logic. |
| Preview model | Same folder, `previewModel.ts` | Pure mapping of validated settings + supplied sample data into renderable regions. Reuse domain calculations. |
| Invoice preview | Same folder, `preview/` | Header/business, invoice metadata, party blocks, item table, totals/footer. Separate styling from editor CSS. |
| Adapter extension | Existing workspace adapter types and preview hook | Business-scoped load/save of one template with clear preview semantics. No shared localStorage or hidden real API request. |
| Web route wrapper | `apps/web/src/pages/settings/InvoiceSettings.tsx` plus `App.tsx` | Thin route composition only; no duplicate editor. |
| Maintainer guide | This document, updated after implementation | Explain real file map, schema changes, field-adding recipe and known gaps. |

Preview save should survive route changes during the mounted preview session; proposed no reload durability unless explicitly added later. Do not claim “saved permanently”. If the business changes, resolve unsaved edits first and load a separate business draft; reset history so business A's data cannot appear under business B.

## 7. Implementation sequence and reviewable milestones

1. **Finalize field matrix:** settle outstanding semantic questions and exact defaults/limits; capture unsupported controls clearly. Deliver an agreed configuration spec.
2. **Shared foundation:** schemas/catalogs/default template and synthetic invoice fixture. Cover validation and immutable IDs. No app-local schema copies.
3. **Editor shell:** separate overview and full-page Customize routes, seven customizer panels, responsive layouts and business-scoped preview adapter. Save/load/reset and guarded transitions work before adding every control.
4. **Core customization:** style, business, invoice and party fields; common visibility/label/order/styling controls. Preview updates immediately and preserves source values.
5. **Item table and custom definitions:** column controls, typed custom fields and realistic long-content fixtures. Hidden columns never change totals.
6. **Print layout and miscellaneous:** margins/density, header/footer/watermark, payment instruction placeholders, terms and signature references. Verify multi-page preview limitations explicitly.
7. **Hardening and handover:** undo/redo, validation across hidden sections, save failure/retry, navigation guards, keyboard access and narrow/short viewports. Update this guide to match actual code.

Each milestone should remain reviewable on its own. This plan does not authorize unrelated backend, invoice numbering, ledger, sync or desktop modifications. No fixed time estimate before final field decisions.

## 8. Validation and acceptance

- Validate on blur; visible errors revalidate during edits. Save validates all panels, opens the first invalid section and focuses its field. Failed validation/save retains the draft.
- Use `useUIAction` with a stable draft revision. Submit button, Enter and unsaved-navigation save share one handler. Verify rapid duplicate saves, fast success, failure/retry and a genuinely edited new revision.
- Undo/redo includes custom definitions and reorder. Reset is undoable; successful save establishes the new baseline and clears history to avoid ambiguity.
- Use finite font/layout IDs; bounded sizes/margins; strict color validation; plain text rendered safely. Validate cross-field width/page-fit constraints, unique IDs and valid orders.
- Fixture matrix: sparse data, long Hindi/English names, multiline address, long description, mixed units, no logo, all optional fields, intra/inter-state tax examples, multiple pages. Use synthetic identifiers; do not copy the supplied business's personal data into fixtures.
- Verify each toggle/label/order/style affects the intended region, hidden values are preserved, and invoice totals stay identical across visual settings.
- Bank/QR/price-history fields never pretend unavailable integrations exist. Nonfunctional options have honest explanations or remain absent.
- Keyboard navigation, screen-reader labels, focus/error states, contrast, image alternatives and reachable controls at narrow/short sizes are required.
- Implementation checks: `pnpm check:shared`, `pnpm turbo run typecheck test`, affected web build. Shared UI changes also require affected desktop typecheck/build compatibility without changing its routes. Domain changes require before/after domain tests. Real API/database work is outside agreed v1.

## 9. Confirmed decisions and remaining clarification

Already answered: web route first; structured visibility/label/order/styling; one template; preview save; A4 preview; existing business logo/signature; party-specific last-five sales/purchase price history.

Remaining clarification: should price history appear only to the operator during invoice entry, or also on the printed/shared invoice? Proposed default is operator-only. Section 5.10 records the retrieval/display proposals for review.

Other defaults above are explicit proposals for review. Production document-required fields, historical reprint stability, authorization, persistent versioning and sync must be designed with the actual invoice backend before production use; changing settings must never silently rewrite an issued transaction.

## 10. Maintainer recipe: adding one field

1. Decide whether it is a template definition, master-data value, invoice value or derived output. Only template presentation belongs in template state.
2. Add stable field ID, schema/default/validation in contracts and export inferred types.
3. Add section binding using shared controls; add preview-model mapping and render binding.
4. Include the field in undo/reset/save and validation; verify visibility leaves invoice calculations unchanged.
5. Update fixture coverage and dictionary. Extend actual platform persistence only when that integration is authorized; never add an app-local fallback schema.
