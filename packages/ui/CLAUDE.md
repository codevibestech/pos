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

Use shared primitives for the UI patterns they already cover:

- Use `Button` and `IconButton` for new actions. The neutral and primary variants
  are compact workspace buttons. Preserve local styling for intentionally
  different controls, such as split actions, row links and calendar buttons.
- `OutlinedField` supports preview and invoice captions. Reuse its error wiring
  for compatible forms. Use `Switch` for the compact checkbox styled as a switch.
- Open dialogs with `Modal` or `Drawer`. Use `PopoverPanel` with
  `useDropdownPopover` for manually positioned workspace menus. Panel content,
  roles and menu-specific keyboard behavior remain with the consumer. A panel
  whose existing CSS handles scrolling can clear the default inline overflow
  with `style={{ ...position, overflowY: undefined }}`.
- Use `TableRegion` where a table needs a flexible scroll container. Keep its
  columns, sticky cells and responsive widths in the module. Use
  `DateRangeFilter` for the matching preset/custom date controls.

`pnpm check:shared` checks native dialog ownership, literal manual popovers, and
button and table wrapper reuse in the migrated Cash & Bank, Expenses and Staff workspaces.

Every mutation form must prevent duplicate submission, including after a fast
save resolves but before close/reset. Reuse useUIAction with a stable immutable
draft revision/confirmation intent; share the guarded save handler across Submit,
Enter and unsaved-change prompts. Keep failures retryable and new drafts usable.
See apps/web/AGENTS.md for the standing policy and required regression scenarios.

Affects both apps that render these screens. If you're changing what a
screen *does* (not just craft/responsiveness — see decision #9), that's a
product question, raise it rather than deciding it in a PR, same as any other
change under `packages/`.
