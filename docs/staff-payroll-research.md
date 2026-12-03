# Staff Attendance and Payroll research

Browser walkthrough on 3 December 2026 in myBillBook, under Staff Management → Attendance & Payroll. One business showed an empty staff list and a plan renewal or upgrade prompt. A second business exposed a populated roster and staff details. The walkthrough opened and cancelled forms. No staff records, attendance, settings, or payments were changed.

## What the browser showed

| Surface | Observed behavior |
| --- | --- |
| Daily roster | Date selector, Today, staff type, and counts for Present, Absent, Half Day, Paid Leave and Weekly Off. Rows show staff identity, Last Month Due, Balance, Attendance, Check In/Out, Location and Clear Dues. The table totals the two monetary columns. Unmarked check-in/out display a prompt to mark present first. P and A are direct controls. The more menu shows Half Day, Paid Leave and Weekly Off. |
| Attendance settings | Mark Present by Default and Geo-tracking were unchecked in the populated business. Geo-tracking says it records location when staff mark attendance. Shift displayed 8 hours and Sunday was selected as weekly off. Manage Users is linked for order-taking and collection permissions. These are selected business values; new-business defaults were not verified. |
| Add and Edit Staff | Add shows required name, Indian mobile and salary, Monthly or Daily payout, salary cycle and outstanding/opening balance with To Pay visible. Date 1 was displayed for both payout types when toggled in the draft. Edit showed existing name, mobile, salary, payout and cycle, and disabled the opening-balance input. Save behavior was not exercised. |
| Staff detail | Staff switcher with Attendance, Payroll, Transactions and Details tabs. Details separates identity/role, salary/cycle and Staff App Access. The observed staff entry had Attendance and Payroll active with Order-taking and Collections inactive. |
| Payroll | Month picker, Total Dues, Last Month Due with Clear Dues, Loan, and a month breakdown with explicit date bounds, Earnings, Payments and Previous Month Balance. The selected current month displayed zero earnings and payments alongside a positive previous-month balance. An asterisk note refers to amounts excluded from the final salary-cycle balance. The displayed values do not establish the formula. |
| Clear Dues | Opens Make Payment with Salary selected, today's date and the amount owed prefilled in the observed case. Cash was displayed initially. Form shows optional remarks and lets the user choose Salary, Bonus, Advance payment or Loan. The form says it automatically creates an Expense in Employee Salary & Advance. Actual posting, its accounting effects and other payment methods were not verified. |
| Transactions and Activity | Staff Transactions initially shows This Week and All Types. The adjacent Staff Activity page has Pending Actions, role/staff views and staff, party, date and transaction-type filters. Its table shows Date, Staff, Transaction type and number, Party and Amount. Treat its scope as separate from an employee payroll transaction list until write behavior is verified. |

## Current POS and proposed APIs

The existing [POS Staff UI](staff-attendance.md) uses session preview data. Shared schemas in `packages/contracts/src/staff-preview.ts` describe form validation, not persistent API contracts. The browser findings below inform proposed POS routes. These paths are design candidates.

| Screen or action | Proposed POS operations | Data or behavior to settle |
| --- | --- | --- |
| Staff directory and profile | `GET/POST /staff`, `GET/PATCH /staff/{staffId}`, lifecycle command | Business scoped roster, stable pagination and filters, normalized staff contact, enrollment date and status. Decide deactivate/reactivate versus deletion and preserve historical records. Define explicit links to Manage Users. |
| Attendance roster and month | `GET /staff-attendance?date=…`, `GET /staff/{staffId}/attendance?month=…`, `PUT /staff/{staffId}/attendance/{date}` | Serve day totals and monthly records. Distinguish unmarked, generated and manual statuses. Use an explicit clear operation or value. Record check-in/out, overtime and source as supported. Verify past/future, employment dates, weekly-off precedence, location and correction behavior. |
| Business settings | `GET/PATCH /staff-attendance/settings` | Versioned shift duration, default marking and weekly off. Research reminder and geo-tracking workflows separately. Decide how settings changes affect prior days and closed cycles. |
| Pay cycle and balances | `GET /staff/{staffId}/payroll?month=…` | Return actual cycle dates and separately named earnings, prior balance, net dues, payments and loan. Confirm monthly and daily formulas, paid status weights, rounding, opening balance, effective salary changes and carry-forward before exposing calculated figures. |
| Clear Dues and transaction history | `GET/POST /staff/{staffId}/transactions`, reversal command if supported | Use integer paise, typed transaction categories, exact date/method filters and idempotent writes. Verify when a staff transaction creates an Expense, its link to the payroll entry, how payment accounts change, and how edits/reversals affect both. Model recording an existing payment separately from moving funds. |
| Export and staff access | Attendance export and existing Manage Users integration after scope verification | POS preview exports attendance CSV. Confirm reference export payloads and permission boundaries before adding payslips, staff app onboarding or collection permissions. |

## Implementation checklist

- [x] Walk through the populated myBillBook roster, settings, add/edit forms, staff details, payroll, Clear Dues and Activity.
- [x] Compare visible reference workflows with the existing POS preview and outline API responsibilities.
- [x] Create the synthetic staff fixture in the designated myBillBook test business with a monthly rate of ₹9,000 and zero opening balance. Staff App sign-in was deferred by the user.
- [ ] Verify reference attendance correction, effective salary-cycle rules, and payout recalculation from controlled inputs. Include monthly/daily, mid-cycle joining, half day, paid leave, weekly off, unmarked days and overtime.
- [ ] Verify a test-only transaction flow and linked Expense in a permitted sandbox, including bonus, advance, loan, collection, reversal and duplicate prevention. Confirm month and dues allocation and the Expense category/account semantics.
- [ ] Confirm access boundaries, staff app enrollment, location treatment, export formats, and scope of Activity. Keep staff payroll records distinct from business memberships unless explicitly linked.
- [ ] Implement tenant-scoped staff master and attendance/settings APIs, then payroll calculations and transaction/Expense posting after rules are established. Use shared contracts and typed clients, Swagger examples and errors, and integration coverage for permissions, tenant isolation, concurrent updates and duplicate writes.
- [ ] Wire the existing web UI and verify reload persistence, staff switching, sidebar totals, month and date filters, backdated changes and transaction reconciliation.

## Follow-up evidence from the test business

| Area | Verified in the browser | Remaining question |
| --- | --- | --- |
| Enrollment | Cycle choices are days 1 through 28. Opening balance offers To Pay and To Collect. Staff App access is described in the enrollment form and there is no visible opt-out on that form. Edit displays a disabled opening balance. | Confirm duplicate phone behavior, enrollment effective date, which edit fields actually save, and whether creating staff immediately provisions access or sends a message. |
| Monthly salary | Payroll Earnings help says the reference uses a 30-day basis in all months. For February it gives two examples: 24 present and 4 absent means monthly salary minus four days of salary, while 7 present means seven days of salary. | Exact switching condition, 31-day behavior, unmarked days, half-day weight, overtime, mid-cycle joining, rate changes and new staff defaults need controlled cases. The examples do not define a complete algorithm. |
| Historical payroll | An anonymized November example showed monthly salary ₹8,000, 2 present days (₹533.33), 5 weekly offs (₹1,333.33), total earnings ₹1,866.67, zero payments, previous balance ₹2,666.67 and displayed balance ₹4,533.33. | The example is consistent with retaining fractional amounts until totals are calculated. Summing displayed rounded earnings and previous balance gives ₹4,533.34, so the server must provide the authoritative balance and a documented rounding policy. |
| Payment methods | Cash, UPI, Card, Netbanking, Bank Transfer and Cheque are visible. Bank Transfer reveals a Payment from selector. Clear Dues prefilled an amount, while the staff detail Make Payment form started blank. | Verify account requirements per method, overpayment/partial payment behavior, selected-cycle allocation and actual linked accounting entries. |
| Loans and collection | Loan displays a different note from Salary. It says loans are added under Loans Advance in the Balance Sheet and reduced by collection. Collect Payment is a separate form, with staff fixed, date, amount, method and optional remarks. It also says collection reduces the staff loan. | Verify allocation when there is no outstanding loan, opening receivables, partial and excess collection, and edit/reversal behavior. Do not assume every collection increments salary payable based on the current POS preview. |
| Transactions | Type filter offers All Types, Salary, Bonus, Advance payment and Loan. Date presets span day/week, rolling windows, month, quarter, fiscal year and custom ranges. No collection filter was visible in that menu. | Verify transaction row payloads and how collected amounts appear in history. Keep stable type and date filtering even where the UI labels evolve. |
| Attendance and staff actions | Current-month attendance showed rows through today, with check-in/out disabled on unmarked days. Staff detail has distinct Deactivate and Delete actions, a download icon and a payment split menu. Pending Actions explicitly describes staff quotations, orders and collections awaiting review. | Verify status/time edits, shifts over midnight, overtime, defaults on historical days, deactivation/reactivation and delete behavior with open balances. Confirm export contents before offering a payslip. Activity is not an audit substitute for payroll. |

During this browser walkthrough the forms were inspected without submitting writes. A later confirmed enrollment created the synthetic staff fixture in the test business. Attendance changes and financial posting remain unverified.

## Phased staff module delivery

### 1. Staff, access and settings

- [ ] Write separate shared contracts for staff detail/list, employment and salary terms, settings and access summaries. Preserve the preview model while wiring live responses. Identify employees by stable ID and avoid linking an employment record to an application user by phone alone.
- [ ] Store business ID on each payroll-owned record, use tenant-safe references and enforce row-level isolation. Define an explicit permission matrix for payroll details, attendance correction, posting/reversal, exports and staff self-service. Establish owner-only payroll access until broader roles are explicitly approved.
- [ ] Implement roster search and active/inactive filters, staff create/detail/update and explicit deactivation/reactivation. Retain historical payroll and attendance. Set effective dates for changes to pay rate, cycle and status. Treat opening balance as the first financial fact with direction, effective date and audit metadata.
- [ ] Implement settings read/save with version checks for attendance defaults, shift length and weekly off. Define effective dates and historical impact before generating defaults. Geo-tracking and reminders require separate permission, consent behavior and delivery verification.

### 2. Attendance reads and writes

- [ ] Return date-specific roster totals and paginated rows, plus individual month attendance with status, origin, time, overtime and any permission-filtered location. Distinguish unmarked from absent and from generated statuses. State which counts include filtered or inactive staff.
- [ ] Use one attendance record per staff/business/local date with version or conflict handling, actor/source and a stable mutation ID. Support explicit correction/reset with auditable prior values. Specify future dates, dates outside employment, overlapping shifts, partially entered times and the effects of changing a time-gated status.
- [ ] Verify that reopening a day or month, changing settings, reactivating a worker and refreshing devices does not silently rewrite history. If the UI action is unsupported, show its actual availability.

### 3. Payroll calculation

- [ ] Capture synthetic golden cases for monthly/daily salary, all attendance statuses, 28/29/30/31-day periods, cycles starting on days 1 and 28, partial employment, salary changes, overtime, opening payable/receivable, arrears, and a rounding case that differs from summing the displayed rows. Include negative and zero balances.
- [ ] Document the agreed calculation as versioned domain logic. Keep an exact intermediate representation and return integer paise with one defined rounding policy. Return cycle boundaries, status counts and earnings components, adjustments, previous balance, payments, outstanding salary and outstanding loan distinctly.
- [ ] Decide how to handle closed periods and retroactive changes. Freeze the facts used by any posted amount or payslip. Make corrections through a documented adjustment flow and keep the original period reproducible.

### 4. Posting and reconciliation

- [ ] Confirm the ledger matrix for Salary, Bonus, Advance, Loan and Collection before implementing writes. Specify cash/bank account movement, expense or receivable treatment, salary-cycle allocation and overpayment rules per type. Reuse the transaction and bank-account rules where they match. A loan must not inherit the Salary expense rule by default.
- [ ] Post each approved payroll record and its linked accounting entry atomically. Use a stable idempotency key, business/staff scope and conflict handling. Return accounting linkage and updated balances. Cover network retries, concurrent Clear Dues, invalid payment accounts, duplicate IDs, and rollback on partial failure.
- [ ] Define reversal or correction of posted records and preserve the original entries. Test that staff totals, Expenses, Cash & Bank and the Balance Sheet reconcile after posting, collection and reversal. Verify that the transaction history and exports use the same source.
- [ ] Keep staff app access management and Staff Activity review as explicit capabilities. Map order-taking, collections and attendance permissions to existing membership controls only after access scope is confirmed.

### 5. API documentation, rollout and acceptance

- [ ] Ship each endpoint with OpenAPI auth, path/query/body fields, response examples, validation errors and the frontend workflow. Include conflict/retry and authorization examples and run the examples against the implemented schemas.
- [ ] Verify migrations on an isolated Neon branch. Exercise cross-business isolation, role denial, safe migration reruns and integration tests for attendance, payroll/ledger reconciliation and retries before rollout.
- [ ] Wire the shared UI entry points and verify real reload persistence, business switching, conflict and invalid-input recovery, summaries, filters, downloads and web/desktop integration. Verify the mobile capabilities separately if enabled.

## First backend slice

- [x] Add owner-only Staff directory CRUD without permanent deletion, a paged daily roster with totals, individual monthly attendance, manual day save/clear, and attendance settings read/save.
- [x] Add shared validation, typed POS API client methods, and Staff Swagger operations with request and response examples.
- [x] Add migration `0028_staff_attendance` with forced tenant isolation for staff, attendance and settings. Attendance references both the business and staff ID. The migration is applied on shared Neon.
- [x] Verify migration replay and the staff HTTP workflow on disposable PostgreSQL. The normal migration runner ran twice and all 160 API integration tests passed. The Staff Swagger example check, typechecks and shared-boundary checks also passed.
- [x] Verify Staff HTTP on an isolated Neon branch, run the migration twice, and then apply it on shared Neon. The shared journal contains the migration checksum once and retains prior entries. All three Staff tables have forced tenant policies and return no records outside a tenant context. The isolated branch was removed.
- [ ] Connect the existing shared Staff UI to the live API. The daily roster currently supplies manual attendance and counts. Payroll dues, generated marks, geo-tracking, and staff access are later work.
- [ ] Verify attendance defaults, employment periods, audit history requirements, effective salary changes, and payroll/ledger behavior before expanding the backend.

The first slice stores the enrollment date from the India calendar and the current lifecycle state. Reactivation keeps previously saved attendance. Salary terms and opening balance are captured on enrollment. Current settings save preferences without generating attendance or retroactively changing marks. Creating an independent Staff record does not provision a Manage Users account. See Manage Users staff in Attendance below for automatic roster enrollment.

### Frontend workflow

1. Use an authenticated business-owner session for all Staff endpoints. `GET /staff` lists staff with status, category, search and pagination filters. `POST /staff` enrolls a new employee with a client UUID, name, phone, category, payout rate, cycle and signed opening balance.
2. Use `GET /staff/{staffId}` to load the profile and `PATCH /staff/{staffId}` to edit directory fields or deactivate/reactivate the employee. Send the last returned `version` as `baseVersion`, and a new `mutationId`.
3. Use `GET /staff/daily-attendance?date=YYYY-MM-DD` for the daily list and summary. Its filters apply to current staff status and exclude staff enrolled after the requested date. Counts include all matching staff before pagination. The month tab uses `GET /staff/{staffId}/attendance?month=YYYY-MM`.
4. Replace one day with `PUT /staff/{staffId}/attendance/{date}`. Send zero for a day with no saved entry. For an existing day, including a previous clear, send its version. A clear sets code and times to null and overtime to zero. Check-out requires an earlier check-in on the same day.
5. Load `GET /staff/attendance-settings`, then use `PUT /staff/attendance-settings` with the current version to replace the preferences. Keep the same mutation ID and payload when retrying an uncertain write. On a stale version, reload and review the current record before submitting a new write.

Swagger lists method-specific examples and the common error envelope. `error.code` is the machine-readable string. `error.message` is optional display text. For validation errors, `error.issues` is an array of validator issue objects with an error code, input path, message, and optional rule details.

## Manage Users staff in Attendance

- [x] Include members with the active `staff` role in the Staff directory and daily/monthly attendance APIs. Existing members are imported by migration `0029_staff_manage_users`. Invitation acceptance and role changes update attendance enrollment in the same database transaction. Pending invitations, revoked memberships and other roles do not create an active attendance-only record.
- [x] Reuse the existing Staff record where the normalized login mobile matches an Add Staff record in the same business. The link keeps the staff ID, directory name, salary terms and attendance history. The link does not grant membership or staff self-service to a manually added phone.
- [x] Return `source` as `manual`, `manage_users` or `linked`. A Manage Users staff member can receive attendance with `pay: null`. Open that profile by its returned Staff ID and send `PATCH /staff/{staffId}` with the latest `baseVersion`, a new `mutationId` and `changes.pay` to add the initial salary terms. Use the returned same staff ID for attendance.
- [x] Stop showing attendance-only staff in the default active roster when their membership is revoked or their role changes. Keep their record and prior marks readable via inactive/all filters. Restoring the Staff role reuses the same ID. Staff whose payroll is configured remain available as payroll staff after Manage Users access is removed.
- [x] Update Staff and Manage Users OpenAPI. Verified all 160 API integration tests, Staff Swagger examples, typechecks and migration lineage. Also verified a populated upgrade from `0028` to `0029` with an existing staff membership, a revoked membership and a matching manual Staff record that already had pay and attendance.
- [x] Run migration `0029` twice and verify Staff HTTP on an isolated Neon branch, then apply and verify it on shared Neon. The journal checksum matched once, the membership trigger and forced RLS were active, and the temporary branch was removed. Shared Neon had no active Staff memberships to link at rollout. Synthetic upgrade and HTTP fixtures verified the linking paths separately.
- [ ] Deploy the updated API and connect the live Staff UI to the server roster and salary setup for `pay: null`.

The managed record's roster name is seeded from the business display name, then account name, then phone. The Staff Directory continues to own its display name afterward. The backfill uses the membership creation date for newly imported records. New Staff role assignments use the date of the change in India. Linked mobile numbers are controlled by the Manage Users identity. Only the existing business owner access can read and mark Staff Attendance through these endpoints.

## Controlled attendance check on 3 December 2026

The synthetic employee had a ₹9,000 monthly rate, a cycle starting on day 1,
and zero opening balance. Repeatedly changing the same date isolated the effect
of each status. The recorded amounts below came from the staff balance. Present
and overtime were also checked in the Payroll earnings breakdown.

| Mark or action | Observed result |
| --- | --- |
| Present | ₹300. The mark and amount survived a browser reload. Payroll showed one paid Present day. |
| Half Day | ₹150 when replacing the Present mark. |
| Paid Leave | ₹300 when replacing Half Day. |
| Weekly Off | ₹300 when applied manually on the same weekday. This did not test automatic Sunday marks. |
| Absent | ₹0. Selecting Absent again retained one Absent day. No clear action was visible in the daily status menu. |
| Check-in and check-out | Blank time fields were editable after Present, and disabled on the unmarked days observed. The edit form offered both times with AM/PM controls. No times were saved and validation across midnight was not tested. |
| Overtime | Pay by hour offered 1×, 1.5×, 2× and custom rates. At the configured eight-hour shift the displayed rates were ₹37.50, ₹56.25 and ₹75 per hour. Fixed amount ₹15 was saved on the Present day. Pay went from ₹300 to ₹315 with overtime separately shown in earnings. Remove Overtime returned the balance to ₹300. Hourly posting was not tested. |

The result for this single day is consistent with ₹9,000 ÷ 30 for fully paid
status and half that for Half Day. It does not establish the full monthly
formula, including February and 31-day adjustments. Selecting 2 December in
the date picker displayed the fixture row even though it was created on
3 December, but a pre-enrollment write was not attempted.

Only the synthetic employee was changed. Fixed overtime was removed and the
fixture was left marked Absent on 3 December with ₹0 due. No payments were made.
The business setting remained Default Present off, shift length eight hours,
and Sunday selected as Weekly Off. Still to verify: business-wide Default
Present effects on current and historical dates, automatic Weekly Off precedence,
manual overrides against generated marks, attendance reset, hourly overtime
posting and time correction rules.

### Default Present and Weekly Off settings follow-up

Temporarily enabled Mark Present by Default in the test business while Sunday
remained selected as Weekly Off. The setting persisted after reload. On Thursday
3 December, two unmarked rows stayed unmarked and the synthetic employee's
manual Absent mark remained. The totals stayed at zero Present and one Absent.
On Wednesday 2 December the roster also stayed at zero across all categories
with the setting enabled. The fixture was created on 3 December, so the
previous-day check included other established staff as well.

Temporarily added Thursday as a Weekly Off while Default Present remained on.
After saving and reloading on the same Thursday, the roster still showed zero
Weekly Off, zero Present and one Absent. The manual mark stayed intact. Since
neither setting generated a mark for the test date, this did not determine
which rule takes precedence when both produce a default on a newly processed day.

Restored and verified the original settings after reload: Default Present off,
Sunday as the sole Weekly Off, eight-hour shift, geo-tracking off and the 10:00
attendance reminder enabled. With the original configuration, Sunday
29 November already showed two Weekly Off marks for existing staff. Their
origin was not visible. The synthetic employee appeared on that historical
roster unmarked. No manual marks were changed during this settings follow-up.

Implementation implications: keep persisted manual marks when settings change.
Do not infer a synchronous bulk rewrite of past or current marks from these
settings saves. A prospective day with both settings configured is needed to
verify generation timing, precedence and what happens when an owner later
overrides a generated status.

### Time, overtime and backdated attendance follow-up

Further tests used only the synthetic ₹9,000/month employee.

| Check | Observed reference behavior |
| --- | --- |
| Before enrollment | The synthetic employee was added on 3 December. On the 2 December daily roster, myBillBook accepted Absent, then Present. Present increased the balance from ₹0 to ₹300. The mark was restored to Absent and the balance returned to ₹0. This differs from the current POS API, which rejects writes before enrollment. |
| Hourly overtime | On a Present day, one hour at 1.5× showed ₹56.25 per hour and added ₹56.25 to the ₹300 balance. The roster showed ₹356.25 and one hour of overtime. Remove Overtime returned it to ₹300. The observed hourly rate agrees with ₹9,000 ÷ 30 ÷ 8 × 1.5 for this fixture. |
| Time validation | Choosing an 08:00 checkout first populated the blank check-in draft with 12:00 AM. Saving explicit 09:00 AM check-in and 08:00 AM checkout was rejected with a time-order message. A 09:00 AM to 06:00 PM edit saved and both times appeared on the roster. Equal-time save was not confirmed. Overnight shifts still need their own test. |
| Editing and resetting times | The Reset Changes control appeared after editing a saved time in the dialog and restored its saved value in the draft. An unchanged pair had no reset control. No action that clears saved times was verified. |
| Status changes and saved times | Switching Present to Absent reduced earnings to ₹0 and kept the 09:00 AM to 06:00 PM times. Switching back to Present restored ₹300 with the same times. POS currently requires times to be null for Absent. Keep the reference behavior and our API rule distinct when deciding whether to allow editing or retain time history separately. |
| Future dates and defaults | Attempting to select 6 December returned to the 3 December roster. No future write was submitted. Same-day settings experiments did not establish the generation schedule or precedence for the first newly processed day on which Default Present and Weekly Off both apply. A prospective observation is still needed. |

The fixture is left Absent on 2 and 3 December. The 3 December test times remain
saved. Overtime was removed and its balance is ₹0. No payment or business
settings changes were made in this follow-up.

## Overtime API behavior

The versioned `PUT /staff/{staffId}/attendance/{date}` endpoint accepts hourly
overtime at a salary multiplier or custom rate, and fixed overtime as a flat
amount. Daily and monthly attendance return the saved pricing snapshot. The API
calculates amounts in integer paise and rounds the total once. Monthly pay uses a
30-day divisor to derive the overtime base rate; Daily pay uses its agreed daily
rate. This policy does not define the wider monthly payroll formula.

Duration-only attendance remains supported. Existing entries keep their minutes
and return `overtime: null` until deliberately priced. For an unrelated time edit,
omit `overtime` to preserve the snapshot. To change its duration or remove it,
explicitly replace it or send `overtime: null` with zero minutes. Replaying the
same successful mutation returns the original saved snapshot.

Use the existing `PUT /staff/{staffId}/attendance/{date}` with the current day
version and a new mutation ID. Send a positive `overtimeMinutes` for
`hourly_multiplier` or `hourly_custom`. A multiplier must be 1, 1.5 or 2 and
requires configured pay. A custom hourly rate or a fixed amount can be used
before salary setup. For `fixed`, send a positive `fixedAmountPaise` and zero
minutes. Attendance must be Present or Half Day.

For an unrelated time edit, omit `overtime` and preserve its duration. If
changing the duration or switching to a status that disallows priced overtime,
replace the pricing explicitly or send `overtime: null` with zero minutes.
Repeating the same successful write returns the original snapshot. Sending
pricing explicitly with a new mutation and version recalculates it against the
current settings.
