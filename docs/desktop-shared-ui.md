# Web and desktop UI

Web and Electron render the same presentation from `@pos/ui`: landing and
registration, dashboard, navigation, parties, account/business settings, business
dialogs, user management, activities, Tally export, and audit vouchers. Styles
live beside the views; both Tailwind entry points scan the shared package.
Desktop retains bundled fonts for offline use.

Each app owns its routes, layouts and platform adapters. Web uses a browser data
router; desktop uses a hash data router, which supports unsaved-navigation guards
when loaded from `file://`.

## Supply platform behavior

Each app has its own `platform/workspaceAdapter.ts`. Shared views receive data
and callbacks through `WorkspaceUIProvider`'s required `value` prop, typed as
`WorkspaceUIAdapter`. It also supplies subscription display data and a `preview`
flag so live adapters can hide demo labels. An app can override any behavior:

```tsx
<WorkspaceUIProvider value={{
  ...dataAndActions,
  saveAccount: (draft) => accountService.save(draft),
  exportParties: (rows) => platform.exportPartyReport(rows),
}}>
  <AccountSettingsView />
</WorkspaceUIProvider>
```

Callbacks accept synchronous or asynchronous implementations. Return `void` or
`true` on success; return `false` to retain the draft/dialog, or throw an error
to display its message. Forms retain their baseline until a save succeeds.
Submissions are serialized and forms are inert while pending. The app owns
success notifications and effects; the UI handles errors and draft state.
Account/business navigation uses Don't Save / Save Changes, including async saves.

`MainSidebar` and `SettingsSidebar` take `currentUser`, `pathname`, `onNavigate`,
`onLogout`, and `onCreateInvoice` directly, without reading a session store.

`AuthLanding` and `AuthRegistration` provide the login drawer and signup page.
They receive the app's brand and auth operations. The shared `AuthProvider` and
`AuthGate` validate the session before rendering protected routes.

## Compose workspace controls

Use `WorkspaceHeader` for a workspace title with an optional badge and actions.
Staff Attendance and Manage Users supply their heading IDs, action contents,
and existing layout classes to the shared header.
Cash & Bank and the other live and preview pages use the same primitives for
their matching headers, tabs, back actions, filters, forms and tables.

Use `WorkspaceTabGroup` with a stable group ID, an option list and the current
value. Pair it with `WorkspaceTabPanel`. The group supplies the shared tab
buttons, selection, ARIA relationships and arrow, Home and End navigation.
Modules own the option labels and icons, content, selection state and styles.
Use separate panels when hidden content needs to stay mounted, such as store
settings forms.

`WorkspaceBackButton` accepts a route or a callback. Use
`WorkspaceFilterSection` to group controlled filter fields, with
`WorkspaceFilterSelect` for supplied option lists and `DateRangeFilter` for
date presets and ranges. Modules own their query state and validation.
`WorkspaceForm` accepts the screen's submit action and retains native validation
when requested. `WorkspaceTable` renders rows, headers and totals, and can be
embedded in an existing scroll area or print layout. `pnpm check:shared` checks
for direct workspace markup that bypasses these components.

## Current integration status

Both apps use backend auth through platform adapters and `@pos/api-client`.
Electron runs auth and encrypted storage in its main process. Web keeps its
browser session adapter. Workspace layouts whose APIs are pending use the
shared restricted adapter, which blocks writes and exports. Shared views import
no Electron, server, or app-specific modules. See [Development authentication](auth-development.md).

## Verification

`workspace-surfaces.css` supplies the hybrid shell's shared screen density.
Account, Print Settings, Manage Users, Invoice Settings, Parties, Items and
Sales use full-height panels, horizontal gutters and compact green headers.
The shell's `--workspace-height` excludes navigation rows. Desktop and mobile
gutters are 8px, with square outer panel corners. Forms retain their existing validation
and actions.

Web and Electron use the shared `HybridWorkspace` shell for horizontal primary
navigation, route-driven context links, and a collapsible tools sidebar. It
reuses the navigation catalog, business picker, and Create split action. Each
app owns collapse persistence, route aliases, authentication and business
switching. Shared settings, Parties, Inventory and Sales pages size to the
available shell viewport and use contained scrolling for dense content. Web
stores collapse under `pos.web.sidebar.collapsed`; desktop uses
`pos.desktop.sidebar.collapsed`.

Run `pnpm check:shared`, `pnpm turbo run typecheck test`, and both app builds.
The UI package tests cover asynchronous failures, retries, duplicate submission
suppression, and independent app callbacks. Browser checks cover the desktop
production renderer with hash navigation, settings save-before-navigation,
user dialogs and activity/voucher views. A packaged Windows runtime still needs
its platform release smoke test.

Shared focus presentation uses one thin green boundary in packages/ui/src/theme.css. Avoid stacking module outlines, Tailwind rings or inset shadows on field borders; grouped fields display focus at their existing outer border. Keyboard controls retain a single inset indicator and forced-colors uses the system highlight.


## Desktop parity integration audit — 2026-12-08

The [desktop integration checklist](../apps/desktop/docs/new_integration_plan.md)
and DWP IDs in the single backlog distinguish implemented screens from offline
adapters. Shared demos, advanced Inventory, barcode and online account/users/Staff
adapters already existed at cc7b023. This pass adds native-authorized local Party
financial reads and report/detail routes, repairs canonical Party navigation with
query-preserving legacy aliases, and runs native queries when Chromium is offline.
The projector/transport/envelope live in common packages; native storage/auth stays
in main. No renderer SQL, raw HTTP paths or tokens are exposed.

Barcode Printing has a distinct cache key under catalogue invalidation: its
item-array result cannot collide with Inventory's catalogue response object.
Desktop print preferences now use account/business-scoped device storage. Old
business-only preferences remain intact for Web and are not silently imported
into another desktop account. Windows system printing still needs physical
acceptance. Invoice preview drafts reset on account/business changes; all demo
results remain session-only and separate from real financial facts/commands.

Manage Users and Account Settings expose **Refresh business access** after
accepting an invitation in the Web app. Main uses the existing refresh-rotation
journal/controller, revalidates access and updates business choices. The refresh
is also available before selecting a business. Missing/invalid
`DESKTOP_WEB_ORIGIN` is reported before issuing/renewing invitation links; set
that HTTP(S) origin in root `.env` and rebuild desktop. Account/user management
remains online. Expenses business-bank selectors and Staff still need offline
hydration/adapters; live merchant routes and offline financial posting are not
implemented by this pass. See DWP-018–022/030/032–034 for the remaining work.

Verification used shared/workspace/environment checks, 183 disposable PostgreSQL
tests without skips and a built Electron real-IPC/SQLite run with synthetic
signing/encryption/HTTP fixtures and Chromium set offline. Reports, canonical
Party aliases, saved invoice details, barcode navigation, membership refresh and
offline relaunch passed. Task-specific temporary keys/profile/scripts/captures
were removed. This is host verification, not physical Windows/printer acceptance.
