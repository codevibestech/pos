# Invoice Settings network findings — 2026-10-29

**Saved and paused at the user's request.** Implementation is deferred until the
user activates a paid subscription and resumes the investigation. The design
notes below are proposals, not work to execute during this pause.

The user authorized the agent to record this test account's Invoice Settings.
Chrome DevTools was operated through the UI. REA then inspected a redacted HAR
derivative offline; REA did not drive or attest to the live browser actions.

## Evidence

- `evidence/invoice-settings-redacted.har`: ten selected records, 99,474 bytes,
  SHA-256 `f692d9e3b0ae9aaee2270f8249e489b29e1d79822dd927c6a31d385316c3bd70`.
- REA retained parent:
  `ev_f864534d4b85d2c628111586ba89727845f5f954667b1967d9d36f5b48e3e943`.
- Summary: `evidence/rea-summary.json`; provenance/ordinal map:
  `evidence/capture-manifest.json`; comparisons: `evidence/verification.json`.
- Original recordings, journal and screenshots stay in ignored `private/`.
  The final original capture is larger than REA's fixed 32 MiB input limit;
  only the small derivative was passed to REA. No recorded URLs were replayed.

REA classifies this as derived, historical-reference evidence, with runtime
attribution unknown. All body strings are redacted (except a synthetic business
UUID), numeric body values become zero, and booleans/nulls/shape are retained.
The error code/message below were checked privately against the original bodies;
they are intentionally not preserved as literal values in the derivative.

## Observed requests

| Request | Observed result and boundary |
| --- | --- |
| `GET /api/web/companies` | 200; returns `{companies:[...]}` including `company_settings.invoice` for accessible businesses. Captured before and after the test. |
| `GET /api/web/companies/{businessId}/company_tnc` | 200; `{tnc:[{type,tnc}],default_tnc}`. This pass observed a read only; the terms write endpoint remains unknown. |
| `PUT /api/web/companies/company_settings` | 400 on both test and restoration saves. Body contains the settings groups directly, plus `user_id`, rather than a `company_settings` wrapper. |
| `POST /api/web/invoice_copilot/upload_css` | 400 during the save sequence; body keys `theme`, `css`, `user_id`. No media upload was deliberately selected. |
| `PUT /api/web/invoice_copilot/set_overlay_pref` | 400 during the save sequence; body keys `overlay_name`, `user_id`. |
| `PUT /api/web/companies/{businessId}` | A separate request returned 200 during each save sequence, including the timestamp flag in `company_settings.invoice`. Subsequent GETs confirmed persistence. |

The 400 bodies contain `error_code`, `error`, `trial_count`, `errors`;
`error_code` was `ERR00002`, with error text
`Feature is not included in your current subscription`. The UI showed a
Renew or upgrade plan dialog. These failed calls do not prove that every part
of the save rolled back: the companion company PUT demonstrably persisted.
No manual API calls, entitlement changes or alternate routes were used.

The dedicated settings PUT included groups `item`, `party`, `loyalty`, `invoice`,
`online_store`, `reports`, `print`, `mbb_pay`, `serialisation`, `cpp`, `barcode`;
the first request also included `godown_enabled_date`. The company PUT carried
a broad company object plus `user_id`; it is not a narrow invoice-only patch.
Do not copy that broad write model into our shared client contract.

## Reversible timestamp test

The visible Show time on Invoices checkbox maps to
`company_settings.invoice.show_timestamp_on_voucher`. Its tooltip says it is
shown only when Invoice Date is today's date; enforcement of that condition
was not tested. The static preview changed from showing a time to a date alone
when the checkbox was cleared; sample amounts do not establish tax behavior.

1. Baseline load original ordinal 3: selected business timestamp flag `true`.
2. Save/restore capture original ordinal 2: settings PUT attempted `false`, 400.
3. Original ordinal 9: companion company PUT sent `false`, 200; its response and
   GET ordinal 31 both showed `false`. Within `company_settings`, the temporary
   company PUT request differed from the baseline only at
   `/invoice/show_timestamp_on_voucher`.
4. The initial restoration click was blocked by the plan dialog and made no
   checkbox change. After reload removed that dialog, the ordinary checkbox and
   Save Changes controls were used to submit the original `true` value.
5. Original ordinal 102: restoration settings PUT attempted `true`, 400.
   Companion company PUT ordinal 108 returned 200 with timestamp `true`.
6. After another reload, GET ordinal 125 showed `true`; its selected business's
   entire `company_settings` object exactly equalled the pre-test GET object.
   The loaded checkbox was checked and Save Changes was disabled. Screenshot:
   ignored `private/restored-timestamp.jpg`.

The restoration PUT response omitted `/godown_enabled_date` present in the
baseline GET, so those two objects are not identical. The final GET-to-GET
comparison is identical. We did not manually set or infer semantics for that
automatically handled field.

## Implementation implications and remaining questions

We have enough evidence to define a bounded presentation-settings model and
separate terms by document type. Our API should validate explicit shared fields,
apply tenant/version/replay checks and commit settings with their sync event
atomically. These are project design choices, not reference API guarantees.

A fully successful dedicated settings/theme save is unobserved for this expired
plan. Terms writes, allowed custom-field/column limits, theme-specific behavior,
other roles/platforms and conditional validation remain unverified. No further
reference writes should be attempted to work around those subscription failures.
Media stays dummy; backend implementation and client integration have not been
added in this investigation pass.
