# packages/ui

Read the root `CLAUDE.md` first.

Keep shared form designs consistent across web and desktop. Match label
placement, control heights, spacing and error states within each form row.
Reuse the shared field styles for native and custom controls. Review the
affected forms at desktop and narrow widths, including empty, filled, focused
and invalid states, when changing shared styles.

Shared design-system + auth-flow package for `apps/web` and `apps/desktop`.
Extracted from `apps/web` because the two apps are meant to render the same
screens (see `apps/desktop/README.md`) — copying them would mean every future
change to the login flow gets made twice, and the second copy is the one that
drifts.

---

## What belongs here

- Design tokens (`src/theme.css`'s `@theme` block) and the CSS that generic
  primitives need (`Drawer`, `Toaster` — slide/backdrop transitions, the
  reduced-motion guard).
- Presentation-only components with no app-specific wiring: `Drawer`,
  `Toaster`, and the auth widgets (`LoginDrawer`, `OtpFields`, `PasswordField`,
  `QrLoginPanel`).
- The hooks and stores those components depend on (`usePhoneField`,
  `useOtpStep`, `usePasswordSetup`, `appStore`, `mockAuthStore`, `toastStore`).
- Only the domain types this package's own code needs (`UserProfile` and
  friends in `src/types.ts`) — not a general home for `Product`/`Party`/
  `Invoice`. Those belong wherever the billing data layer gets decided, not
  here, and not by drive-by addition.

## What does not

- **App route compositions.** Route files, layouts, routers and platform adapters
  stay per-app. The user requested identical web/desktop UI with injectable
  behavior: presentation now lives in `src/workspace`, including settings,
  parties and reports. `WorkspaceUIProvider` accepts app-owned data/callbacks;
  auth accepts `AuthUIAdapter`. See root `docs/desktop-shared-ui.md`.
- **Money and tax math.** That is `@pos/domain`, full stop — see the root
  `CLAUDE.md`. Nothing in here should ever compute a rupee figure itself.
- **Persistence.** Dexie (web) and better-sqlite3 (desktop, per
  `apps/desktop/CLAUDE.md`) are deliberately different per app. Do not add an
  abstraction here to paper over that until there's a real reason to.
- **`mockAuthStore` is still a mock.** Its localStorage-backed phone→password
  map is a stand-in until the real API-backed auth lands (see
  `apps/web/docs/decision.md` #11). When that happens, its three methods get
  real implementations in one place and every consumer — both apps — picks it
  up unchanged.

## Consuming this package

Ships TypeScript + JSX source, no build step, same as `@pos/domain`: `"main":
"./src/index.ts"`, and its own relative imports carry explicit `.ts`/`.tsx`
extensions. Consumers need `allowImportingTsExtensions: true`.

`react`, `react-dom` and `react-router-dom` are peer dependencies — they must
resolve to the same instance as the app's own copy, or hooks/context (and
`useNavigate`) break. Each app supplies its own data router (`createBrowserRouter` for
web, `createHashRouter` for desktop — Electron loads its renderer from `file://`,
where `BrowserRouter`'s history API assumptions don't hold).

Each consuming app's own entry CSS must do, in this order:

```css
@import "tailwindcss";
@import "@pos/ui/theme.css";
/* Also add @source pointing from the entry CSS to packages/ui/src. */
```

## Changing this package

Build screens through component composition. A screen can compose feature
components, and feature components can compose shared primitives. Before adding
markup for a reusable control or presentation pattern, check `src/components`
and existing workspace components. Keep routing, data fetching, and business
state with the caller. Pass controlled state, accessible labels, actions and
layout classes through props. Preserve the existing layout when migrating a screen.

Use shared primitives for the UI patterns they already cover:

- Use `WorkspaceHeader` for page headers with actions and `WorkspaceTitle` for
  a standalone page title. Use `WorkspaceBackButton` for back actions and
  `WorkspaceTabGroup` with linked panels for tabs. Compose filter sections from
  `WorkspaceFilterSection` and shared field controls. Pass `actions` for a
  wrapping toolbar that keeps filters grouped and actions aligned at the end.
- Use `WorkspaceDirectoryLayout` and `WorkspaceDirectorySidebar` for a detail
  view with a selectable directory. Keep selection, navigation, controls and
  pagination in the caller. Apply `workspace-directory-entry` to row links or
  buttons and set `aria-current` on the selected entry. Use `WorkspaceDirectorySearch`
  for the directory search field. Pass `mobilePicker` where a compact selector
  replaces the scrolling list. Use `WorkspaceDetailCard` and `WorkspaceDetailValues`
  for the section frame, headings and label/value grids inside these views.
- Use `Button` and `IconButton` for new actions. The neutral and primary variants
  are compact workspace buttons. Preserve local styling for intentionally
  different controls, such as split actions, row links and calendar buttons.
- Use `ActionMenu` for row, document and toolbar menus. Pass commands as
  callbacks and route destinations as `to` links. Supply disabled reasons where
  users need them and keep composite menu contents inside the shared popover.
- `OutlinedField` supports preview and invoice captions. Reuse its error wiring
  for compatible forms. Use `Switch` for the compact checkbox styled as a switch.
- Compose native fields with `FormInput` (including radio and checkbox types),
  `FormSelect` for basic dropdowns, and `FormTextarea` for multiline text. They
  render native controls with the common `pos-form-control` theme hook. Use
  `SearchSelect` or `MultiSelect` when the interaction requires those behaviors.
  Use `FilePicker` to select one file and support reselecting it. It can supply
  an open action to a custom trigger. Keep validation, preview and persistence
  with the existing caller. Preserve the field's label, ref and native semantics.
- `WorkspaceForm` keeps native submission and the successful-save callback in
  one place. Pass the validated submit action and keep draft state in the caller.
  Pass `noValidate={false}` for forms that use native constraint validation.
  `WorkspaceTable` composes `TableRegion` with native table sections, including
  grouped headers and totals. Pass rows, loading states and action callbacks
  from the feature. Use the embedded variant inside an existing scroll region
  or document layout.
- Open dialogs with `Modal` or `Drawer`. `Modal` has a compact centered default.
  Use `pos-modal-content` for scrollable content and include `pos-modal` when an
  additional class extends that default. Use `PopoverPanel` with
  `useDropdownPopover` for manually positioned workspace menus. Panel content,
  roles and menu-specific keyboard behavior remain with the consumer. A panel
  whose existing CSS handles scrolling can clear the default inline overflow
  with `style={{ ...position, overflowY: undefined }}`.
- Use `TableRegion` where a table needs a flexible scroll container. Keep its
  columns, sticky cells and responsive widths in the module. Use
  `DateRangeFilter` for the matching preset/custom date controls.
- Use `PagePagination` for numbered pages, `PaginationControls` for navigation
  backed by offsets or cursors, and `LoadMoreButton` for appending results. Keep
  the existing toolbar or footer and pass its button classes and status text.
- Use `LoadingSpinner` for a loading view, `RefreshIndicator` for background
  refresh, and `Button` with `pending` for an action. These compose the same
  `Spinner`. Use `ContentSkeleton` for cards, `TableSkeletonRows` inside table
  bodies and `SkeletonLayout` with `SkeletonBlock` for custom shapes. Announce
  loading once in the surrounding scope and preserve reduced-motion handling.

`pnpm check:shared` checks the shared header, back action, tab, form, table,
button and filter boundaries across the Web and desktop UI. It also checks
native dialog ownership, manual popovers, inline form controls, file pickers, pagination and
loading markup.

Every mutation form must prevent duplicate submission, including after a fast
save resolves but before close/reset. Reuse useUIAction with a stable immutable
draft revision/confirmation intent; share the guarded save handler across Submit,
Enter and unsaved-change prompts. Keep failures retryable and new drafts usable.
See apps/web/AGENTS.md for the standing policy and required regression scenarios.

Affects both apps that render these screens. If you're changing what a
screen *does* (not just craft/responsiveness — see decision #9), that's a
product question, raise it rather than deciding it in a PR, same as any other
change under `packages/`.
