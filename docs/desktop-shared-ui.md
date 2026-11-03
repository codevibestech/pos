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

`LandingView` takes a brand, current user, and a `renderLogin` slot.
`CreateAccountView` and `LoginDrawer` accept an `AuthUIAdapter` for account lookup,
password verification/setup, OTP send/verify, and successful authentication.
Registration also takes `onSuccess`; login can override success navigation.
Set `demo` only for mock adapters to display the demo OTP.

## Current integration status

Both apps explicitly opt into `usePreviewWorkspace` and `useMockAuthAdapter` to
preserve the scaffold. These are demo adapters, not backend integration or
authorization. User roles and balances remain sample presentation data. Tally
export, business deletion, and invitations retain their existing preview behavior.
Desktop SQLite, secure storage, printing and filesystem operations belong in
its platform adapter when those integrations are implemented. Shared views
import no Electron, server, or app-specific modules.

## Verification

Run `pnpm check:shared`, `pnpm turbo run typecheck test`, and both app builds.
The UI package tests cover asynchronous failures, retries, duplicate submission
suppression, and independent app callbacks. Browser checks cover the desktop
production renderer with hash navigation, settings save-before-navigation,
user dialogs and activity/voucher views. A packaged Windows runtime still needs
its platform release smoke test.
