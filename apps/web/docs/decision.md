# Decisions

> Root AGENTS.md/CLAUDE.md and docs/shared-code.md govern this document.
> Earlier browser offline billing/write queues and local tax-helper guidance
> are superseded: web is back-office with offline reading only. Offline-first
> billing belongs to desktop/mobile. Use @pos/domain for money, @pos/contracts
> for portable schemas, @pos/api-client for transport and @pos/ui for common UI.

Choices already made, why, and what they cost. Append new entries at the bottom; do not silently
reverse one — supersede it with a new entry.

---

## 1. Local-first writes, background sync

**Decision.** Invoices are written to IndexedDB (Dexie) first and pushed to the API afterwards by
`useSyncEngine`, which drains rows marked `PENDING_SYNC` when connectivity returns.

**Why.** Retail counters lose internet constantly. Billing that blocks on a network call stops the
queue, and a stopped queue loses the customer.

**Cost.** Ids must be generated client-side, so the server cannot own the sequence. Sync conflicts
are possible and not yet handled — the current engine retries on the next `online` event and gives
up on the first failure in the batch.

---

## 2. `taxCalculator.ts` is the only place GST is computed

**Decision.** Every rupee figure in the app comes from `src/utils/taxCalculator.ts`. No component
does its own arithmetic.

**Why.** GST has real legal consequences. Inclusive vs exclusive, the CGST/SGST split, and paisa
rounding each have exactly one correct answer, and duplicated maths drifts.

**Cost.** Slightly more ceremony for one-off figures. Accepted.

---

## 3. Tailwind v4 via `@tailwindcss/vite`, no config file

**Decision.** Styling is Tailwind v4 wired through the official Vite plugin. Theme tokens live in a
`@theme` block in `src/index.css`. `postcss` and `autoprefixer` were removed.

**Why.** v4 is CSS-first — a JS config is no longer the source of truth, and Lightning CSS handles
vendor prefixing internally. Keeping a PostCSS chain alongside it adds a second pipeline for nothing.

**Cost.** Anyone arriving from v3 will look for `tailwind.config.js` and not find it. Documented in
`CLAUDE.md` and `design.md`. Do not reintroduce it.

---

## 4. TypeScript `strict` enabled early

**Decision.** `"strict": true` in both `tsconfig.app.json` and `tsconfig.node.json`.

**Why.** Turned on while the codebase was a scaffold: zero errors to fix. The same change after
fifty components is a week of work, and money code benefits most from `strictNullChecks`.

**Cost.** None so far — build and lint were clean immediately.

---

## 5. `lucide-react` for icons, not Phosphor

**Decision.** The app uses `lucide-react`. The reference template uses Phosphor Icons.

**Why.** `lucide-react` was already a dependency, and the reference is a visual target, not a
dependency list. Adding a second icon set to match glyph-for-glyph costs bundle size for no user
benefit.

**Cost.** A few icons will not match the reference exactly. Accepted — match the *weight and size*,
per `design.md`. Never mix the two sets.

---

## 6. No router until there is a second screen — *superseded by 10*

**Decision.** `App.tsx` rendered the page directly, with no `<Routes>` table.

**Why.** One screen does not need a route table.

**Outcome.** Held until the sign-up screen arrived, then cost three lines to add, exactly as
predicted. Routes now live in `App.tsx`: `/` → `Landing`, `/create-account` → `CreateAccount`.

---

## 7. Brand name is a placeholder

**Decision.** UI copy uses `BRAND` in `src/pages/Landing.tsx`, currently `'Acme Billing'`. The Dexie
database is still named `myBillBook`.

**Why.** No final name yet. Keeping the display name in one constant makes the rename a one-line
change.

**Cost.** The database name is a storage key — renaming it orphans every existing local database.
It stays until there is a real name *and* a migration. Do not "tidy" it.

---

## 8. Keyboard-first is an architectural constraint

**Decision.** Ref forwarding and focus management are built into the core UI utilities from the
start, not added per-feature. Global shortcuts are registered in one place. See `rules.md`.
Shared modals and drawers focus the first visible, editable form field on open.
Dialogs without an editable field keep the browser's default focus behavior.

**Why.** Counter staff work faster on keys than on a mouse, and a scanner is a keyboard. Components
that swallow refs cannot be focused programmatically, so retrofitting keyboard support means
rewriting them.

**Cost.** Every shared input component carries a `forwardRef` and a focus contract. Slower to write
the first ten components, far cheaper than the alternative.

---

## Loading and feedback across modules

This is a high-priority UI requirement for every module. Use the shared `@pos/ui`
loading patterns across web and desktop. Keep navigation, tabs, filters and
keyboard focus stable. Show skeletons shaped like the incoming content in the
waiting panel. Use a spinner during app and session startup or when the layout is
unknown. Keep matching cached data visible during background refreshes.

Keep pending, empty, missing-record and failed states separate. Announce pending
work to assistive technology and use static skeletons for reduced motion. Show
retry inside the area that failed. Put submit progress inside the initiating button
and retain the draft and the existing mutation identity for an uncertain outcome.

Before shipping a module, verify direct refresh, slow responses, rapid tab and
record changes, failed saves and retry, keyboard focus and session expiry.

---

## 9. UI quality calls are made while building, not asked about

**Decision.** Ordinary UI craft is decided at build time by whoever writes the screen. Fitting
content to the viewport, responsive sizing, focus states, empty and error states, truncation, touch
target sizes, animation timing — none of these need a round-trip to confirm. Build it right, then
say what was decided.

**Why.** These are craft decisions with a known-good answer, not product decisions. Asking about
each one turns a ten-minute screen into a conversation, and shipping the rough version "for now"
means it never gets fixed. Only genuine product questions — what a screen does, what it is called,
what the flow is — go back to the user.

### Standing defaults

- **The primary action fits in the viewport.** If content pushes the submit button below the fold,
  that is a bug in the layout, not a scroll the user should perform.
- **Responsive units over magic pixels.** Reach for `min()`, `clamp()` and `dvh` before hard-coding
  a smaller number. A fixed value that fits today's window breaks on a shorter one — see the QR
  panel in `LoginDrawer`, sized `min(10rem, 26dvh)`.
- **Every interactive element has a visible focus ring**, per rule 1 in `rules.md`.
- **Loading, empty and error states ship with the happy path**, not in a follow-up.
- **Numbers are `tabular-nums`**; long text truncates rather than reflowing a layout.
- **Icons carry an `aria-label`** when they are the only content, and are hidden from assistive tech
  when decorative.
- **Animation stays under 250ms** and respects `prefers-reduced-motion`.

### Hunt the glitch before shipping

Do not wait for the glitch to be reported. Before calling a screen done, drive it and check:

- **Every control is actually hittable.** An overlay can sit *above* a control visually and still
  let the click fall through to what is underneath — or block a control it merely overlaps. Verify
  with `document.elementFromPoint()` on the control's centre, not by looking at a screenshot.
- **Overlays do not cover each other's controls.** A toast must not land on a modal's close button.
- **Dismiss and close paths.** Backdrop click, `Esc`, the X, and the success path each close exactly
  the thing they should, and nothing else.
- **State resets.** Reopening a closed overlay starts clean; nothing leaks from the last visit.
- **Rapid and empty input.** Submit with an empty form, double-submit, and let timers expire.
- **Verify at a real viewport size first.** A backgrounded or freshly-resized pane can report a
  0×0 or absurdly small viewport for a call or two — every control reads as unreachable, which looks
  exactly like a real hit-testing bug. Confirm `window.innerWidth/innerHeight` are sane before
  trusting a failed `elementFromPoint` check.

**Known trap:** a modal `<dialog>` out-ranks a `popover` for hit-testing. Anything painted over an
open modal must render *inside* that modal, or its clicks will hit the dialog instead — which is why
`Toaster` has an `inModal` outlet and `Drawer` renders it.

**Two more `<dialog>` traps, both learned the hard way:**

- **Never set `position` on a dialog.** A Tailwind `relative` class overrides the UA's
  `position: fixed` for a modal, dropping it into document flow. It still reports `:modal`, but it
  adds its own width to the page, the browser scroll-jumps to it on focus, and it scrolls with the
  document. Check `getComputedStyle(dialog).position === 'fixed'` when a modal misbehaves.
- **A dialog defaults to `overflow: auto`.** Animating anything inside it beyond its own box makes
  the dialog show scrollbars for the length of the animation — they flicker in and out and shift the
  content. Give the dialog `overflow-hidden` whenever its contents animate.

**Cost.** Occasionally a call will not match the product owner's taste. That is cheaper than the
round-trip — when it happens, the correction becomes a line in `design.md` or `rules.md` rather than
a one-off fix.

---

## 10. One auth flow, two shells

**Decision.** The phone → OTP state machine lives once in `src/hooks/useOtpAuth.ts`, and the paired
input fields once in `src/components/auth/OtpFields.tsx`. The login drawer and the `/create-account`
screen are **presentation only** — they supply a shell, a heading and a submit label, nothing more.

**Why.** The two surfaces do the same thing and look different. Copying the flow would mean every
future change — real OTP endpoint, rate limiting, resend behaviour, error copy — has to be made
twice, and the second copy is the one that gets missed. Rule 3 in `rules.md`: two uses means extract.

**Consequences.**
- Swapping in the real auth API touches one file, and both screens follow.
- `useOtpAuth` takes `active` so the drawer does not steal focus while closed, and `onSuccess` for
  what genuinely differs — the drawer closes, the sign-up screen navigates home.
- Field ids are namespaced via `idPrefix` so both can be mounted at once without duplicate DOM ids.

**Cost.** One indirection between the screen and its logic. Worth it the first time the OTP contract
changes.

---

## Open

- **Sync conflict resolution.** Last-write-wins vs server-authoritative is undecided. Needed before
  multi-device stores.
- **`usePermission()`** is specified in `CLAUDE.md` but not built. RBAC gating has no implementation
  yet.

---

## 11. Password auth is mocked in a persisted directory, layered onto the OTP primitives

**Decision.** Registration is now phone → OTP → **set password**. Login is phone → **password**
by default; **Forgot password?** drops into phone(known) → OTP → **set new password**, then logs
in. A new `useMockAuthStore` (Zustand + `persist`, localStorage-backed) holds a `phone → password`
map so "already registered", "wrong password", and "old password stops working after reset" all
behave believably across reloads — not just within one render.

**Why.** The previous `useOtpAuth` hook fused phone-entry, OTP-verify and "log the user in" into one
inseparable unit. Password auth needs the phone and OTP pieces *without* that binding — the same OTP
step now also gates a password reset, not a login. Splitting was necessary, not optional.

**What changed.** `useOtpAuth` is gone, replaced by three single-purpose hooks composed per screen:
`usePhoneField`, `useOtpStep`, `usePasswordSetup`. `OtpFields` is now props-driven instead of coupled
to one hook's return shape, so it serves both "editable phone → OTP" (register) and "phone already
known → OTP" (forgot password) without forcing a caller to fake unused fields.

**Cost.** More files, but each one is small and does one thing — per rule 3. `CreateAccount` and
`LoginDrawer` each compose 2–3 hooks now instead of consuming one; that composition is visible in the
component, which is the point.

**Mock boundary.** `mockAuthStore.ts` is the only place a "backend" is faked for auth. Replace its
three methods (`hasAccount`, `setPassword`, `verifyPassword`) with real API calls and every screen
that calls them is untouched.

## Root-policy alignment — 2026-11-02

This entry supersedes earlier decisions requiring browser offline financial
writes, app-local tax math or duplicated presentation. The root-policy notice
above is authoritative. Legacy files remain pending scoped integration; this
documentation change does not approve or implement those legacy paths.
