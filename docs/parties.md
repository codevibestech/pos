# Parties API

The Parties API manages customers, suppliers, categories, addresses, custom
fields, credit settings and contact bank metadata. Request and response schemas
live in `@pos/contracts`. Web, desktop and mobile can use
`createApiClient(...).parties` from `@pos/api-client`. The development API
serves Swagger at `/docs` and the generated spec at `/openapi.json`.

Use a business-scoped access token. Active business members can read profiles and
definitions. Writes and bank detail reads require current owner membership. The
API gets the business and actor from the verified session.

| Method and path | Shared client method | Result |
| --- | --- | --- |
| GET `/parties` | `parties.list(query)` | Lightweight profiles, filtered count, page and per-page size |
| POST `/parties` | `parties.create(input)` | Created profile and optional original opening entry |
| GET `/parties/{id}` | `parties.get(id)` | Full profile, including archived state and original opening entry |
| PATCH `/parties/{id}` | `parties.patch(id, input)` | Updated profile |
| POST `/parties/{id}/archive` | `parties.archive(id, input)` | Archived profile |
| POST `/parties/{id}/restore` | `parties.restore(id, input)` | Restored profile |
| GET `/parties/{id}/bank-details` | `parties.bankDetails(id)` | Owner-only bank metadata and party version |
| PATCH `/parties/{id}/bank-details` | `parties.setBankDetails(id, input)` | Party ID, new version and whether metadata exists |

Categories and custom fields each expose the five operations below. Use
`parties.categories` for `/parties/categories` and `parties.customFields`
for `/parties/custom-fields`.

| Method relative to the definition collection | Client method | Result |
| --- | --- | --- |
| GET collection | `list(query)` | Definitions, count and paging. Categories include an active party count per row |
| POST collection | `create({ id, mutationId, name })` | Created definition |
| PATCH `/{id}` | `rename(id, { mutationId, baseVersion, name })` | Renamed definition with the same ID |
| POST `/{id}/archive` | `archive(id, { mutationId, baseVersion })` | Archived definition |
| POST `/{id}/restore` | `restore(id, { mutationId, baseVersion })` | Restored definition |

## Integration behavior

- Generate UUIDs on the client for new records and mutations. Send the last read
  version as `baseVersion` for edits. An identical retry returns the original
  response. A stale version or mutation ID reused with a different actor or
  request returns 409. Keep the same ID for a network retry and use a new one for
  a changed edit.
- Party list filters include `search` on name/phone, `type` and `categoryId`.
  Search treats percent and underscore as literal characters. Sort by `name`
  or `createdAt` with `sortOrder=asc|desc`. An ID tie breaker keeps ordering
  deterministic within a dataset. `page` defaults to 1 and `perPage` defaults
  to 25 with a maximum of 100. `includeArchived=true` includes archived rows.
  Concurrent edits can shift offset pages. Names and phone numbers can repeat.
- Profile PATCH merges fields. Omit a field to keep it or pass `null` for a
  nullable field to clear it. Billing uses `address`, `stateCode`, `city` and
  `pincode`. `shipping` replaces the collection and its default together.
  Preserve the UUID of an edited address. Supply up to 20 addresses with one
  default ID, or use `{ addresses: [], defaultAddressId: null }` to clear them.
- Credit is stored as `creditPeriodDays` and nullable `creditLimitPaise`.
  Defaults are 30 days and no limit configured. An explicit zero limit is
  retained. The UI adapter supplies normalized days. GSTIN, PAN and pincode
  receive format validation. DOB is checked against the current India date.
- Category names and custom field labels are unique within their active kind
  after trimming and case folding. Assign or clear `categoryId` with a party
  patch. Clear active assignments before archiving a category. Restoring a party
  drops its assignment if that category was archived meanwhile.
- `customValues` replaces the values array using stable `{ fieldId, value }`
  pairs. Renames preserve values. Archiving a field keeps existing values and
  blocks new or changed values for that field. Omit a value from the replacement
  array to clear it. A party can have up to 20 values, and a business can have up
  to 20 active custom field definitions.
- Optional `openingEntry` is accepted at creation with `id`, nonzero signed
  integer `amountPaise` and `asOfDate` in YYYY-MM-DD. Positive means receivable
  and negative means payable. Omit it for zero. PostgreSQL prevents edits or
  deletes to this original fact. Archive rejects a party with an opening entry,
  invoice or ledger entry.
- Save party bank metadata through its separate PATCH with the account number
  repeated as `confirmAccountNumber`. Other metadata can be omitted. Pass
  `details: null` to clear it. The bank write shares the party version. If bank
  save fails after profile creation, use the existing party ID and retry only
  the bank write. Full account details are returned only by the owner-only GET
  and stay out of general profile, sync and replay responses. Format checks
  provide no verification of bank or UPI identity.

```ts
const { party } = await client.parties.create({
  id: partyId,
  mutationId,
  name: "Example Supplier",
  type: "supplier",
  phone: "9990000000",
  creditPeriodDays: 14,
  openingEntry: { id: openingId, amountPaise: -25000, asOfDate: "2026-11-05" },
});

await client.parties.patch(party.id, {
  mutationId: editMutationId,
  baseVersion: party.version,
  changes: { categoryId, email: null },
});
```

## Storage and rollout

Migration `0008_parties.sql` retains legacy party IDs and contact columns, widens
the version and adds defaults for new fields. Legacy rows receive the customer
type and default credit period. The two new tables use FORCE RLS and composite
tenant foreign keys protect assignments and opening entries. A successful
mutation, replay record and `party`, `party-category` or `party-custom-field`
sync event commit in one transaction. A party archive publishes a tombstone.
The party create event includes the original opening entry.

Run the existing migration workflow for the intended database before starting
the updated API. The integration suite uses an isolated PostgreSQL container.
It covers HTTP and Swagger, category counts, authorization, tenant isolation,
bank data visibility, immutable openings, stale writes and retry behavior. A
disposable upgrade from 0007 through the normal migration runner preserved an
existing party and confirmed that its version can exceed the previous smallint
limit. Re-running the migration runner succeeded.

[Transactions and party balances](transactions.md) documents the implemented
financial posting, history, balance and running-statement APIs, including original
opening entries. The preview screens still need platform adapters. Outstanding and ageing cover posted invoices. Import, provider lookups and messaging
remain in [the shared backlog](settings-backlog.md).
