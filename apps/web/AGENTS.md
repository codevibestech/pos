# Web agent instructions

Read root AGENTS.md, root CLAUDE.md, docs/shared-code.md and this app's CLAUDE.md.
Root policy takes precedence. Our scope is web; do not edit apps/desktop without
an explicit request. Keep common presentation/behavior in shared packages.

## Parties routes

Use `/app/home/parties`, `/app/home/parties/new` and
`/app/home/parties/:partyId` for web. The canonical base
path is defined in src/config.ts and injected into the shared view. Preserve old
link redirects and keep the sidebar active. Pagination query parameters must
not be presented as implemented behavior until they actually control table loading;
the current preview renders all filtered rows. See README.md for current behavior.

## Mandatory input validation

Every existing form changed in a task and every new form must validate its inputs.
Use appropriate required/optional rules, trimmed values, lengths, formats, numeric
ranges, real dates and cross-field consistency. Optional fields must accept blank
values; validate their format when supplied. Preserve identifiers such as account
numbers as strings. Never reject legitimate names merely because they contain
spaces, punctuation or non-English characters.

Portable rules belong in @pos/contracts, with inferred types. Money parsing and
calculation belong in @pos/domain. Reuse shared field components and validation
hooks; avoid per-field copies, large condition chains and duplicate regexes in
apps. Validate on blur, revalidate visible errors as the user edits, and validate
the entire draft on submission, including hidden sections. Show clear inline
errors, mark invalid controls accessibly and focus/reveal the first invalid field.
Do not save or close after validation or platform-save failures. The backend must
validate independently when real integration is added.

## Mandatory duplicate-submission protection

This applies to every module, existing forms changed in a task and all new forms:
create, update, save, delete, export requests and other mutations. Repeated clicks,
Enter presses and confirmation/navigation saves must not repeat the same action.
Button disabling alone is insufficient: use the shared useUIAction runner with
a stable immutable draft revision or confirmation intent, including the interval
after a fast operation resolves and before the form closes/resets. All entry
points for one save must call the same guarded handler. Keep controls disabled
while pending/closing. Do not create a new guard key inside the submit handler.

Mark a revision accepted only after success; false results, thrown errors and
validation failures must remain retryable. Save & New and genuine edits get a
fresh revision. Do not deduplicate records by name, use a global lock across
unrelated forms, or impose an arbitrary click-delay timer. Verify rapid double/
triple submit, failure/retry and fresh-draft behavior; keep regression coverage in
the shared runner. When real APIs are integrated, use their approved idempotency/
mutation-ID contract and reuse that identity on retries; do not assume a UI guard
protects server retries or introduce/change an API contract without coordination.

Use compact, centered responsive modals with constrained width/height, scrollable
content and reachable actions. Keep the existing Don't Save / Save Changes
confirmation unless the user explicitly requests different behavior. Verify
desktop and narrow/short browser viewports and remove temporary verification files.

Reports default to compact density: about 15px titles, 12px body text, 32px
desktop controls and 8px vertical table-cell padding. Reuse shared report density
variables across report screens; keep mobile controls reachable and preserve
sticky header offsets when changing grouped table heights. Do not use browser
zoom or CSS transforms to make oversized screens appear smaller.
