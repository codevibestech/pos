# Staff attendance and payroll in Web

Web opens `/app/staff-attendance-payroll` from Staff Management → Attendance &
Payroll. `/app/staff-management` redirects there. Manage Users remains in both
Staff Management and Settings; it is a separate business-access workflow.

Web uses the existing `@pos/api-client.staff` methods through its authenticated
workspace session. All Staff endpoints require the selected business owner.
The shared screen and dialogs live in `packages/ui/src/workspace/staff`.
Web keeps queries keyed by business and account and resets open editors when
that scope changes. See the [Staff API workflow](staff-payroll-research.md#frontend-workflow)
and the **Staff** group in [local Swagger](http://localhost:3000/docs/#/Staff).

The screen participates in the shared workspace surface/density selectors, using
the existing full-width panel, green header, color tokens and outlined captions.
Table scrolling stays inside its region and modal actions stay reachable in
narrow/short viewports.

The roster composes `StaffRosterHeader`, attendance totals, shared filters and
`StaffRosterRow` for each employee. `StaffDetail` composes `StaffDetailSidebar`,
shared tabs and back navigation, and separate Attendance, Payroll, Transactions
and Details panels. The detail view keeps the active staff and transaction
filters available when switching tabs.

## Live workflows

- The empty roster shows the first-staff onboarding action. Add Staff saves
  the profile and initial pay terms using the default Staff type. The daily
  roster supplies saved marks and totals across matching records. The detail
  view reads the selected profile and month. The list and staff picker follow
  their respective API offsets.
- Present, Absent, Half Day, Paid Leave and Weekly Off are saved manually.
  Check-in, check-out and overtime require a saved Present or Half Day mark.
  Changing to another status clears the time and overtime. Reset to default
  clears the saved mark, time and overtime. Weekly off and default presence
  remain display preferences. Attendance totals and the CSV use saved marks.
- Settings save default presence, working minutes and weekly off days.
  Reminder controls show their preview-only status.
- Manage Users members with the active Staff role can receive attendance
  before their salary is set. The existing editor accepts initial pay terms
  for those profiles. Linked mobile numbers are read-only. Configured pay
  terms are displayed as read-only. Manual staff can be deactivated and
  reactivated. Linked attendance-only staff follow their Manage Users role.
- Writes reuse the same command identity for an uncertain response. On a
  stale version the view refreshes the server record and keeps the draft
  open. Review the latest values before applying the draft again.

## Desktop offline

Desktop (staff-v1, owners only) reads Staff from its local workspace and saves
every Staff write offline: Add Staff, profile/pay/status edits, attendance marks
and settings. Saves queue as upload commands and apply the same rules as the
API (shared `@pos/api-client` `staff-rules.ts`).

- Staff added offline keep the India date they were added (today back 7 days),
  so marks made before upload stay valid.
- Linked Manage Users staff accept marks and first-time pay setup offline;
  mobile and status stay read-only.
- If the same profile, day or settings changed elsewhere first, the upload
  becomes a conflict in the Sync panel; the owner chooses Discard or Replace.

Web keeps calling the API directly. Details, commands and errors are in
[the sync guide](sync.md#offline-staff-desktop-web-parity-phase-7).

## Payroll and payment controls

The roster retains Balance, Last Month Due and Clear Dues. The detail view
retains Payroll, Transactions, Make Payment and Collect Payment. Payment
dialogs open and validate draft input. Confirming a valid live draft displays
that posting is unavailable and keeps the draft open. Live balances, payments,
collections and dues display as unavailable. Staff Delete also remains visible
and explains the available deactivation action. The staff attendance download
exports saved marks for the chosen month as CSV.

## Session preview

- The shared view's session preview starts with one explicitly labelled mock
  employee, Demo Staff (synthetic phone 9000000000, monthly salary ₹8,000, zero
  opening balance). Authenticated Web uses the live roster.
- Add Staff opens the validated salary/opening-balance draft. Saving adds a row
  to this page session. Clicking its name opens details, edit/deactivate actions
  and payment history. Inactive staff remain available through the filter.
- P/A and the more menu mark the selected day. Half Day, Paid Leave, Weekly Off,
  overtime and resetting the manual status are connected. Dates before staff
  enrollment and future dates cannot be marked. Time entry validates same-day
  ordering; resetting both times does not change attendance.
- Settings control preview reminders, default presence, shift duration and weekly
  off. Weekly off precedes default presence; explicit marks take priority. Dates
  before enrollment and future dates receive no generated default.
- Clear Dues opens a payment draft, prefilled with the current positive preview
  balance. Salary/Advance, method, date and remarks are collected. Accepted
  payments appear once in history; the displayed as-of balance is opening balance
  less outgoing payments plus collected payments through the selected date,
  using shared integer-paise helpers.

## Provenance

Session preview state is held in React memory and resets when the view is
unmounted. Its draft activity has no effect on live staff, payroll or accounts.

The seven user-supplied screenshots on 2026-11-28 establish the visible populated
table, staff form, attendance menu, type filter, settings, payment draft and time
picker. They do not establish wire contracts, first-time defaults, payroll math,
role enforcement or successful writes. The empty onboarding state, session
history, same-day time restriction and Monthly/Daily draft choices are POS UI
decisions; they are not claims of complete reference parity. Original user
screenshots are preserved. Unfinished work is tracked in
[`docs/project-backlog.md`](project-backlog.md#staff-attendance-and-payroll-ui--2026-11-28)
under STAFF-UI IDs.
