# DWP-038 — Physical Windows acceptance checklist

These checks need real hardware, a signed installer and a second PC, so the
automated suite (`pnpm --filter desktop test:app`, see DWP-035/036) cannot run
them. DWP-038 stays open until every row below has a recorded result.

Use synthetic test data only (a throwaway business, made-up parties/items).
Never use the shared Neon database for destructive steps; point the build at a
staging or disposable API.

## How to record a result

For every step fill in **Result** (`pass`, `fail` or `blocked`), **Date**,
**Who**, the **Build** (installer file name/version), and **Notes** (what you
saw; attach a photo or screenshot path for printing). A `fail` needs a backlog
item linked in Notes.

## Test machines

| Role | Windows edition / build | Printer(s) | Recorded by | Date |
|---|---|---|---|---|
| PC A (primary counter) | | | | |
| PC B (second counter / other PC) | | | | |

## 1. Installation on another PC

| # | Step | Expected | Result | Date | Who | Build | Notes |
|---|---|---|---|---|---|---|---|
| 1.1 | Copy the installer to PC B (which has never had the app) and run it. | Installs without admin errors. SmartScreen/signing prompt matches the recorded signing-policy limitation (still unverified). | | | | | |
| 1.2 | Launch from the Start menu, sign in with a test owner. | Dashboard opens; the sync badge reaches "Synced". | | | | | |
| 1.3 | Disconnect the network, restart the app. | Opens straight into the workspace with "Working offline." | | | | | |
| 1.4 | Uninstall, then reinstall the same build. | Behaviour matches the documented policy for local data (kept or removed); nothing from another account is visible. | | | | | |

## 2. Printing

| # | Step | Expected | Result | Date | Who | Build | Notes |
|---|---|---|---|---|---|---|---|
| 2.1 | Issue a sale invoice, choose Print, and pick a real A4 printer. | The printout matches the on-screen document: number, GSTIN, totals and tax lines. | | | | | |
| 2.2 | Same as 2.1, but print to an 80 mm (and 58 mm, if available) thermal printer through the Windows driver. | Readable, not clipped, with correct totals. | | | | | |
| 2.3 | Save the same invoice as a PDF. | The PDF opens and matches the printout. | | | | | |
| 2.4 | Print barcode labels from Items → Barcode with the saved print settings. | Label size and count match the settings; the barcodes scan. | | | | | |
| 2.5 | Print while offline, with an invoice still pending sync. | Prints the issued snapshot. The pending state is shown in the app, not on paper. | | | | | |

## 3. Upgrade

| # | Step | Expected | Result | Date | Who | Build | Notes |
|---|---|---|---|---|---|---|---|
| 3.1 | On PC A, while offline, issue two invoices with the previous release. Then install the new release over it. | Upgrades in place; both invoices are still listed as pending with the same numbers. | | | | | |
| 3.2 | Reconnect. | Both invoices upload once; the badge reaches "Synced"; the server shows no duplicates. | | | | | |
| 3.3 | Issue the next invoice. | The number continues the series without a gap or a reuse. | | | | | |

## 4. Physical restart

| # | Step | Expected | Result | Date | Who | Build | Notes |
|---|---|---|---|---|---|---|---|
| 4.1 | Offline: issue an invoice, then hold the power button (hard power-off) within a few seconds. | After boot the invoice is still there with the same number and pending. | | | | | |
| 4.2 | First launch ever on a fresh profile: sign in, then power off immediately. | Known automated finding (DWP-036): Chromium writes the safeStorage key file (`Local State`) about 10 s after first launch. Record whether the session, and any data saved before the cut, survives. | | | | | |
| 4.3 | Windows Update reboot while the app is open with pending invoices. | They are still pending after the reboot and upload once. | | | | | |

## 5. Two-PC conflict

| # | Step | Expected | Result | Date | Who | Build | Notes |
|---|---|---|---|---|---|---|---|
| 5.1 | PCs A and B on the same business, both online. Give an item 1 unit of stock. | Both show 1 unit. | | | | | |
| 5.2 | Take A offline and sell 1 unit on A. On B (online), sell 1 unit. | Both bills are issued with different device-series numbers. | | | | | |
| 5.3 | Reconnect A. | A's invoice goes to owner review as a conflict. The issued document is kept, not deleted or renumbered. | | | | | |
| 5.4 | Resolve on A as owner. | Both PCs agree on stock and on the list of invoices. | | | | | |
| 5.5 | Repeat 5.2–5.3 with a party credit limit instead of stock. | Same conflict handling. | | | | | |

## Sign-off

| Signed off by | Date | Remaining failures / follow-ups |
|---|---|---|
| | | |
