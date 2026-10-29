# Business settings: recorded API behavior

Observed 2026-10-29 in the signed-in test business, web app 9.25.1. A temporary
City edit was saved, the original City was saved again, and the page was reloaded.
Both PUTs returned HTTP 200. The final GET and reloaded form show the original
City. No credentials or OTP were needed from the user.

## Observed requests

| Evidence | Original HAR ordinal | Request | Response |
| --- | --- | --- | --- |
| NET-BIZ-001 | 0 | PUT `/api/web/companies/{businessId}` — temporary City edit | 200, company object containing edited City |
| NET-BIZ-002 | 8 | PUT `/api/web/companies/{businessId}` — restore original City | 200, company object containing original City |
| NET-BIZ-003 | 17 | GET `/api/web/companies` — subsequent page reload | 200, `{ companies: [...] }`, active company has restored City |
| NET-BIZ-004 | 51 | GET `/api/web/companies/{businessId}/company_tnc` | 200, `{ tnc: [...], default_tnc: string }` |

These local NET-BIZ IDs label the extracted records. The actual REA parent
Evidence ID is
`ev_c27d938910e39eab3c4fe153cc581fa2a47be41e607e2a132df9e23ff8997c7f`.
The REA summary is [retained here](evidence/rea-summary.json); the complete
export is in the ignored private folder for local follow-up.

## Request and response structure

The PUT sends a JSON object with these top-level keys:

```text
id, name, gst_number, address, business_type, industry_type,
mobile_number, pan_number, company_settings, email,
incorporation_type, user_id
```

`address` contains `street_address`, `state`, `city` and `pincode`. In these
records the first three are strings and `pincode` is an integer. The three
classification fields are strings in this request; their full enum/encoding
contracts have not been established. `gst_number` and `pan_number` are null
in this account's recorded save. There is no separate `isGSTRegistered` property
in this request, despite that name on the UI radio group.

The PUT includes a broad `company_settings` object, beyond the profile fields
being edited. Observed branches include `item`, `party`, `loyalty`, `invoice`,
`online_store`, `reports`, `print`, `mbb_pay`, `serialisation`, `cpp` and `barcode`.
The TDS/TCS booleans occur at
`company_settings.invoice.source_tax.tds_enable` and `tcs_enable`.
The signature-box setting occurs at
`company_settings.invoice.show_emptybox_for_signature`; the business-details
array occurs at `company_settings.invoice.business_additional_settings` and
was empty. Their transaction effects and nonempty element contracts remain unknown.

The two PUT bodies differ at `/address/city` and
`/company_settings/godown_enabled_date`. The latter was submitted automatically
by the reference UI; the agent did not operate an inventory setting. The
restoration verifies the City, not byte-for-byte rollback of all server metadata.

The PUT response is a company object directly. The GET returns a list of
companies with profile fields, settings and access/subscription metadata, including
`role`, `permissions`, `disabled_via_subscription` and `feature_limits` in the
recorded list. A returned field is not proof of its enforcement or every role's
rights. The selected company's identity is kept consistent during verification;
the other returned business is not used to infer this business's behavior.

[Network observations](evidence/network-observations.json) preserve observed JSON
types and keys. They describe samples, not required/optional schema guarantees.

## Evidence handling and limits

Chrome's sanitized HAR still contains business data and may contain JSON-body
credentials in unrelated records. The original 83-record recording is kept
only under `private/`, which is ignored by Git. It was not supplied wholesale
to REA.

The [redacted HAR](evidence/business-settings-redacted.har) contains four selected
records. Header/cookie/query/initiator metadata and unrelated traffic are removed;
JSON string values and numeric values are masked, with stable synthetic IDs and
City markers used to retain the sequence. Booleans, nulls and field structures
are retained. Body sizes are recalculated. These are transformed bytes, not
original wire bytes. The [manifest](evidence/capture-manifest.json) records the
source and derivative SHA-256 digests, ordinal mapping, transformations and checks.

REA successfully decoded all four derivative records through
`inspect_web_network_capture` and inspected their retained capture preview.
Its authority is `historical-reference`, with live runtime attribution unknown.
The UI actions and private original comparisons establish the edit/restore
sequence; REA validates and retains the supplied capture rather than independently
performing or authenticating those live actions. No recorded URL was replayed.

The user described the subscription as expired. This account successfully saved
the City through the inspected UI despite that reported state. This does not
establish plan-wide availability or unlock the staff invitation flow. The exact
plan and effective permission matrix remain unresolved.

Server validation/error cases, concurrency/replay semantics, the GST-registered
branch, uploads, other roles, Android and Windows remain untested. The original
City was established from the UI and private restore journal; this evidence set
does not preserve a pre-edit GET for a full-profile before/after comparison.

## Implication for our backend

The proposed POS profile module remains the next implementation boundary. Keep
our narrower, validated profile patch and tenant identity from verified claims.
Do not copy the reference app's broad settings PUT or accept caller-supplied
`user_id` as authority. Keep pincode as text in our design, preserving leading
zeros; the reference sample's integer is an observed difference.

The classification wire fields are now observed, but full catalogs/IDs are not.
TDS/TCS, invoice presentation, inventory, online store and staff access should
remain separate modules with their own evidence and contracts.
