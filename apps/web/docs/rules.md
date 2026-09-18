# Rules

Non-negotiable engineering rules for this codebase.

---

## 1. Keyboard-first / no-mouse-needed

**The entire system must be operable without a mouse.** A cashier at a busy counter has one hand on
a scanner and one on the keyboard. Any flow that requires a click is a defect, not a missing nicety.

This is an architectural constraint, not a polish pass. Focus management and ref forwarding go into
the core utilities **from day one** — retrofitting keyboard support onto components that swallow
refs is a rewrite.

### What must be fully keyboard-driven

- Every billing input and form submission
- Line-item table navigation, including cell-level editing
- Search dropdowns and party/item pickers
- Modals, confirmations, and drawers
- Print and save actions

### Global shortcuts

| Key | Action |
|---|---|
| `Alt+N` | New invoice |
| `F2` | Focus the item search / add-item row |
| `F3` | Focus the party (Bill to) field |
| `F4` | Open payment mode |
| `F7` | Save draft |
| `F8` | Save & share |
| `Esc` | Close the topmost overlay, or blur the active field |
| `Enter` | Commit the field and advance to the next |
| `Tab` / `Shift+Tab` | Move between fields in visual order |
| `↑` `↓` | Move between rows, or between dropdown options |
| `←` `→` | Move between cells inside the line-item grid |

Register global shortcuts in **one** place. Scattered `window.addEventListener('keydown')` calls
across components fight each other and cannot be reasoned about.

### Implementation requirements

- **Forward refs on every input-like component.** Any component wrapping `<input>`, `<select>`,
  `<textarea>`, or a focusable div exposes the underlying node. No exceptions — a component that
  cannot be focused programmatically cannot participate in a billing flow.
- **Focus is explicit and visible.** Never `outline: none` without replacing it with the focus ring
  from `design.md`. The operator must always know where they are.
- **`Enter` advances, it does not submit** — except on the final field of a form, or on an explicit
  submit control. An accidental submit mid-bill costs more than an extra keystroke.
- **Trap focus in modals**, restore it to the trigger on close, and close on `Esc`.
- **Dropdowns are arrow-navigable** with a highlighted option, `Enter` to pick, `Esc` to dismiss —
  and they must not steal focus on open.
- **Barcode input never depends on a focused field.** It is captured globally via
  `useBarcodeScanner` and routed to the active bill.
- **Every shortcut is discoverable.** Show the key cap in the button label per `design.md`. A
  shortcut nobody can find does not exist.
- **Never trap the user.** If a widget captures arrow keys, `Esc` or `Tab` must always release it.

### Definition of done

A feature ships only after it has been driven start-to-finish with the mouse physically unplugged.

---

## 2. Responsive in the same commit

**Every screen ships desktop, tablet and mobile together.** Responsiveness is part of building the
screen, not a pass that happens later — "we will make it responsive afterwards" is how a layout ends
up needing a rewrite instead of a media query.

### Breakpoints

Tailwind defaults, mobile-first. Write the base styles for the phone, then widen.

| Range | Target | Tailwind |
|---|---|---|
| `< 640px` | Phone | base (no prefix) |
| `≥ 768px` | Tablet | `md:` |
| `≥ 1024px` | Desktop counter | `lg:` |

Never start from the desktop layout and bolt on `max-*` overrides. Base first, then `sm:` `md:` `lg:`.

### What has to adapt

- **Sidebar** — full rail at `lg:` and up; below that it becomes an off-canvas drawer behind a
  hamburger. Content never gets squeezed under a 232px rail on a tablet.
- **Line-item table** — a real table at `md:` and up. On a phone each line becomes a stacked card:
  item name and stock on top, qty / rate / amount on one row beneath. Never make the operator scroll
  a table sideways to read a total.
- **Drawers and modals** — side drawer on desktop, full-width sheet on a phone.
- **Summary panel** — beside the items at `lg:`, below them on smaller screens, with the grand total
  pinned to the bottom edge so it stays visible while scrolling.
- **KPI and card grids** — 1 column, then 2 at `md:`, then 4 at `lg:`.

### Rules

- **No horizontal page scroll at any width.** Keep a 16px side gutter on a phone.
- **Touch targets are at least 44×44px** below `lg:`. The compact desktop density in `design.md` is
  for mouse and keyboard, not thumbs.
- **Keyboard-first and touch coexist.** Rule 1 still applies at every width, but a phone has no
  `F2`. Every shortcut must also have a visible control — a shortcut-only action is unreachable on
  mobile.
- **Use `inputMode`** so phones open the numeric keypad for quantities, rates and OTPs.
- **Type scale holds.** Do not shrink the `design.md` sizes further on small screens; reflow the
  layout instead.

### Definition of done

Checked at **375px**, **768px** and **1280px** before the work is called finished.

---

## 3. Reusable and shared by default

- **Two uses means extract.** The second time a pattern appears, it moves to a shared component or
  hook. Not the third.
- **Look before writing.** Check `src/components/ui/`, `src/hooks/`, and `src/utils/` first.
  Re-implementing something that already exists two folders over is the most common defect here.
- **One home per concern.** All GST maths lives in `src/utils/taxCalculator.ts`. All offline writes
  go through the Dexie layer. All HTTP goes through `apiClient`. If you are writing a second
  implementation of something, you are writing a bug.
- **Shared utilities are pure.** No component imports, no store reads, no side effects — so they
  stay testable and reusable.
- **Domain types live in `src/types/index.ts`.** Extend it; do not declare a local variant of a type
  that already exists.

---

## 4. Optimized

Correct first, then fast. But do not ship the obviously slow thing.

- **Virtualize long lists.** Item catalogues and invoice lists use `@tanstack/react-virtual`.
  Rendering 5,000 rows to the DOM is not acceptable on counter hardware.
- **Never compute money in render.** Totals come from `taxCalculator`, memoized on the line items.
- **No network call on the billing hot path.** Tax, search, and totals resolve locally against
  IndexedDB. The counter cannot wait on a round trip.
- **Debounce search input**, but never debounce a barcode scan.
- **Memo deliberately.** `useMemo` / `useCallback` where a real re-render cost or a dependency
  identity demands it — not sprinkled everywhere.
- **Stable keys.** Use entity ids, never array indices, for anything reorderable or editable.

---

## 5. Naming

| Thing | Convention | Example |
|---|---|---|
| Component file & export | `PascalCase` | `InvoiceTable.tsx` |
| Hook file & export | `useCamelCase` | `useBarcodeScanner.ts` |
| Utility file | `camelCase` | `taxCalculator.ts` |
| Type / interface | `PascalCase`, no `I` prefix | `LineItem` |
| Union members & enum-likes | `SCREAMING_SNAKE` string literals | `'PENDING_SYNC'` |
| Constants | `SCREAMING_SNAKE` | `MAX_KEY_INTERVAL_MS` |
| Booleans | `is` / `has` / `can` prefix | `isSyncing`, `canEditPrice` |
| Handlers | `handle` in the component, `on` in the prop | `onScan={handleScan}` |
| Folders | `kebab-case` | `components/billing/` |

Names say what a thing *is*, not what it is made of. `PartyPicker`, not `SearchableDropdown2`.

---

## 6. Comments

**Short and precise.** One line, explaining *why* — never *what*.

```ts
// ponytail: 35ms threshold separates scanner bursts from human typing; tune per device.
const MAX_KEY_INTERVAL_MS = 35
```

- No commented-out code. Git remembers.
- No block headers, banners, or decorative separators.
- No JSDoc on obvious functions. Reserve it for shared utilities with non-obvious contracts.
- If the comment is longer than the code, the code needs renaming, not explaining.

---

## 7. TypeScript

`strict` is on in both tsconfigs, with `verbatimModuleSyntax`, `erasableSyntaxOnly`,
`noUnusedLocals` and `noUnusedParameters`. In practice:

- Type-only imports must be `import type { X } from '...'`.
- No `enum` and no `namespace` — use union string literal types.
- Unused variables break `npm run build`, not just lint.
- `any` needs a one-line comment justifying it. `unknown` plus a narrow is nearly always better.

Every change must leave `npm run build` and `npm run lint` clean.
