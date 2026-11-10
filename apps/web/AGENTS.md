# Web agent instructions

## User-directed ownership boundary (2026-11-05)

Work on frontend UI and existing-API integration for web only. Read
`docs/auth-development.md`, the module guide and backend/shared contracts before
integration; the complete repository may be inspected. Treat `apps/api` as
read-only, including its tests and test runners. Backend developers own API
implementation, migrations and security behavior. Report missing contracts or
backend defects rather than changing them. Shared frontend UI, portable client
helpers and form validation still follow the mandatory shared-first workflow;
preserve existing API wire contracts and desktop/mobile app source.

Browser tests may launch the unmodified API against disposable fixtures. Never
use shared Neon as a test fixture. Network fault injection belongs to web tests,
not API middleware/routes. Changes to backend behavior require a new explicit
request.

Read root AGENTS.md, root CLAUDE.md, docs/shared-code.md and this app's CLAUDE.md.
Root policy takes precedence. Our scope is web; do not edit apps/desktop without
an explicit request. Keep common presentation/behavior in shared packages.

## Parties routes

Use `/app/home/parties`, `/app/home/parties/new` and
`/app/home/parties/:partyId` for web. The canonical base
path is defined in src/config.ts and injected into the shared view. Preserve old
link redirects and keep the sidebar active. Web now supplies an opt-in live Parties adapter: search/category/type/sort/page
queries control server loading. Reuse shared schemas/client and the coordinated
session lock. Do not infer balances from opening entries. Read docs/parties.md
for supported flows, pending backend decisions and retry limitations.

## Compact workspace UI

Match the density of existing workspace screens such as Parties before adding
new layouts. Use compact headings, cards, controls, gaps and table rows while
keeping labels readable and focus indicators visible. On list screens, fit the
panel to the available viewport and keep the header, summary and filters in
view. Put vertical scrolling and narrow-screen horizontal overflow inside the
table region, with a sticky column header. Account for the mobile navigation
bar when sizing the panel.

## Tooltips and hints

Add tooltips or contextual hints wherever they help users understand an icon-only
action, shortcut, calculation, filter, disabled state or consequential action,
even when the task does not explicitly request them. Make essential guidance
visible inline and associate it with the control for assistive technology.
Tooltips for interactive controls should also be reachable with keyboard focus.

When wiring an existing UI to an API, preserve its controls and actions unless
the user requests a redesign. Find every surface that uses the changed control,
including list filters and create/edit dialogs. Verify those surfaces in the
browser before claiming UI parity and record any checks that could not run.

## Mandatory input validation

Use the shared outlined caption and field styles for controls in the same form
row. A persistent caption, such as a radio group title, should float at the
same border as the other controls instead of adding a separate label row.

Every existing form changed in a task and every new form must validate its inputs.
Use appropriate required/optional rules, trimmed values, lengths, formats, numeric
ranges, real dates and cross-field consistency. Optional fields must accept blank
values; validate their format when supplied. Preserve identifiers such as account
numbers as strings. Never reject legitimate names merely because they contain
spaces, punctuation or non-English characters.

Portable rules belong in @pos/contracts, with inferred types. Money parsing and
calculation belong in @pos/domain. Reuse shared field components and validation
hooks; avoid per-field copies, large condition chains and duplicate regexes in
apps. Show validation errors only after a submit attempt, then revalidate as
the user edits. Validate the entire draft on submission, including hidden
sections. Show clear inline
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

Preserve the existing design during integration. Use existing navigation and
actions; do not add shell/status bars or blanket-disable entire screens.

2026-11-05 business-flow decision: standalone /app/setup was rejected. Reuse
the original Create Business modal. Creation (including required State field and
automatic first-business prompting) is deferred pending the user/backend decision;
do not guess a state or send incomplete creation payloads. The user approved a
business-switch dropdown in the existing sidebar business-name block.

Specific backend exception authorized 2026-11-05: make State optional only for
business creation, with nullable profile/sync representation and its migration/tests.
This does not authorize unrelated backend changes. Do not add a State input or
guess a jurisdiction; modal classification/profile integration remains separate.

2026-11-06 approved Manage Business integration supersedes the earlier creation
deferral: reuse existing modal; State stays optional/absent. Keep existing business
selected after create; select the first when none was selected. Require explicit
GST Yes/No before profile Save. Backend remains read-only. Shared client workflow
owns temporary context/recovery; never publish temporary tenant tokens to UI.
