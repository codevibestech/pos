# Design

Visual language for the POS. Everything here is read off the reference build in
`template/balaji-pos-desktop.netlify.app.html` — open it at
`http://localhost:5173/template/balaji-pos-desktop.netlify.app.html` while the dev server runs.

**Character:** a dense desktop billing tool, not a marketing site. White cards on a light grey
desk, one confident green for money-positive actions, small type, tight rows, no decoration that
does not carry information. The operator stares at this for eight hours — it stays calm.

---

## Colour

### Primary — green

| Token               | Hex       | Use                                                        |
| ------------------- | --------- | ---------------------------------------------------------- |
| `primary`           | `#00A651` | Primary buttons, active nav, focus rings, positive figures |
| `primary-hover`     | `#008F45` | Button hover                                               |
| `primary-active`    | `#007A3B` | Button pressed                                             |
| `primary-deep`      | `#00703A` | Text on light green fills                                  |
| `primary-tint`      | `#EAF7F0` | Active nav background, selected row, badge fill            |
| `primary-tint-weak` | `#F6FCF8` | Hovered table row                                          |
| `primary-border`    | `#A9E3C4` | Border on tinted surfaces                                  |

Green means money in and confirmed action. Never use it for a destructive control.

### Ink

| Token       | Hex       | Use                               |
| ----------- | --------- | --------------------------------- |
| `ink`       | `#1A1A1A` | Headings, amounts, item names     |
| `ink-body`  | `#4B5563` | Body copy, table values           |
| `ink-muted` | `#6B7280` | Labels, column heads, helper text |
| `ink-faint` | `#9AA0A6` | Placeholders, disabled, units     |

### Surface & border

| Token            | Hex       | Use                                |
| ---------------- | --------- | ---------------------------------- |
| `bg`             | `#F5F6F8` | App background behind cards        |
| `surface`        | `#FFFFFF` | Cards, sidebar, inputs, table body |
| `surface-alt`    | `#FBFBFC` | Zebra rows, table head             |
| `surface-sunken` | `#EDEEF1` | Inset wells, skeletons             |
| `border`         | `#E8EAED` | Default card and input border      |
| `border-strong`  | `#DDE1E6` | Table dividers, input hover        |
| `border-heavy`   | `#C9CDD3` | Dragged / resizing column          |

### Status

| Meaning                   | Text      | Fill      | Border    |
| ------------------------- | --------- | --------- | --------- |
| Warning · due · pending   | `#B45309` | `#FFF8EB` | `#FBE3B8` |
| Danger · overdue · delete | `#E11D48` | `#FEECF0` | `#FF8A80` |
| Amber accent icon         | `#F59E0B` | —         | —         |
| Deep warning text         | `#7C2D12` | —         | —         |

Status colours appear as **chips**, not as full-row backgrounds — an overdue invoice gets an amber
chip, the row stays white.

---

## Type

Two families, both from Google Fonts.

- **Poppins** — headings, screen titles, and every rupee figure. Weight 600/700.
- **Inter** — all UI text: labels, table cells, buttons, helper copy. Weight 400/500/600.

Numbers always render with `font-variant-numeric: tabular-nums` so columns align.

### Scale

Desktop POS density — smaller than a typical web app. Do not scale these up.

| Role                    | Font    | Size / weight                       |
| ----------------------- | ------- | ----------------------------------- |
| Screen title            | Poppins | 24px / 700                          |
| KPI figure              | Poppins | 27px / 700                          |
| Card title              | Poppins | 15px / 700                          |
| Section label           | Poppins | 13px / 500                          |
| Table cell, emphasis    | Inter   | 13px / 600                          |
| Table cell, normal      | Inter   | 13px / 400                          |
| Button, nav item        | Inter   | 13.5px / 600                        |
| Field label             | Inter   | 12px / 600                          |
| Column head (UPPERCASE) | Inter   | 11.5px / 600, letter-spacing 0.04em |
| Helper / sub-line       | Inter   | 11px / 400                          |

---

## Shape & depth

- **Radius:** `8px` chips and inputs · `10px` buttons and nav items · `12px` cards and panels.
- **Card shadow:** `0 1px 2px rgba(16, 24, 40, 0.05)` — one step only, borders do the separating.
- **Primary button glow:** `0 8px 18px -10px rgba(0, 166, 81, 0.8)`.
- **Modals:** `0 24px 48px -12px rgba(16, 24, 40, 0.18)`.

No gradients on surfaces. No blur. Elevation is a border plus a hairline shadow.

---

## Layout

```
┌────────────┬──────────────────────────────────────────────┐
│  sidebar   │  page header: title + context sub-line       │
│  232px     ├──────────────────────────────────────────────┤
│  fixed     │  content — cards on #F5F6F8, 20px gutter      │
│  #FFFFFF   │                                              │
└────────────┴──────────────────────────────────────────────┘
```

- **Sidebar** `232px`, white, fixed at `lg:` and above. Brand lockup on top, then the full-width
  green **New Invoice** button, then nav. Below `lg:` it becomes an off-canvas drawer behind a
  hamburger — the counter machine is the primary target, but every screen still works on a tablet
  and a phone (see `rules.md`, rule 2).
- **Nav item:** icon + label, `10px` radius. Active = `primary-tint` fill with `primary` text and
  icon. Trailing count badge in grey; a status badge (`Due`) uses the warning chip.
- **Page header:** Poppins 24/700 title, with a `ink-muted` 12px sub-line carrying date and
  financial year — e.g. `Wednesday, 12 August 2026 · FY 2026-27`.
- **Content gutter:** 20px. Card padding 16–20px. Grid gap 16px.

---

## Components

### Input

White, `1px solid border`, `10px` radius, 38px tall, value in Inter 13/600. Label sits **above** in
Inter 12/600 `ink-muted`. Focus is `primary` border plus a 3px `primary-tint` ring — never a browser
outline, and never removed without a replacement (see `rules.md`).

### Table — the line-item grid

The core surface of the product.

- Head: `surface-alt` background, Inter 11.5/600 UPPERCASE `ink-muted`, `border-strong` bottom rule.
- Row height 52px. Item cell is two lines: name in Inter 13/600 `ink`, stock in 11/400 `ink-faint`
  (`In stock: 12 PCS`).
- Numeric columns right-aligned, tabular. Qty uses a `−` / `+` stepper flanking the value.
- Row hover `primary-tint-weak`; keyboard-focused row `primary-tint` with a 2px `primary` left edge.
- Last row is the **add-item affordance**: a dashed `primary-border` strip, `primary` text,
  `Add item — type name, code or scan barcode`.

### Summary panel

Right-hand column, `12px` radius card. Label/value rows in Inter 12.5/500 `ink-muted` against
tabular values; a `border-strong` rule above the total; total in Poppins 15/700 `ink`. Below it the
amount in words — `Rupees 2,037 only · payable on delivery`.

### Buttons

| Variant   | Fill             | Text       | Use                       |
| --------- | ---------------- | ---------- | ------------------------- |
| Primary   | `primary`        | white      | Save & Share, New Invoice |
| Secondary | white + `border` | `ink-body` | Save draft                |
| Ghost     | transparent      | `ink-body` | Print, table actions      |
| Danger    | `#FEECF0`        | `#E11D48`  | Delete line, void invoice |

All `10px` radius, 38px tall, Inter 13.5/600, icon 17px on the left.

Every button that has a keyboard shortcut shows it as a trailing key cap — Inter 11/600 `ink-faint`
in a `6px`-radius `surface-sunken` chip. The shortcut is part of the label, not a tooltip.

### Chips

`8px` radius, 11.5/600, status fill + text pair from the table above. Used for payment mode, sync
state, `Due ₹12,400`, GST rate.

---

## Icons

Reference build uses Phosphor; this project has **`lucide-react`** installed and that is what we
use — see `decision.md`. Match the reference weight by sticking to the default lucide stroke at
`size-4` (16px) inline and `size-[17px]` in buttons. Do not mix icon sets.

---

## Wiring it up

Tailwind v4 is CSS-first, so tokens live in a `@theme` block in `src/index.css` — there is no
`tailwind.config.js` and one should not be added.

```css
@import "tailwindcss";

@theme {
  --color-primary: #00a651;
  --color-primary-hover: #008f45;
  --color-primary-active: #007a3b;
  --color-primary-deep: #00703a;
  --color-primary-tint: #eaf7f0;
  --color-primary-tint-weak: #f6fcf8;
  --color-primary-border: #a9e3c4;

  --color-ink: #1a1a1a;
  --color-ink-body: #4b5563;
  --color-ink-muted: #6b7280;
  --color-ink-faint: #9aa0a6;

  --color-bg: #f5f6f8;
  --color-surface: #ffffff;
  --color-surface-alt: #fbfbfc;
  --color-surface-sunken: #edeef1;

  --color-border: #e8eaed;
  --color-border-strong: #dde1e6;
  --color-border-heavy: #c9cdd3;

  --font-sans: "Inter", system-ui, sans-serif;
  --font-display: "Poppins", system-ui, sans-serif;
}
```

That yields `bg-primary`, `text-ink-muted`, `border-border-strong`, `font-display` and so on.

---

## Status

Resolved. `src/features/auth/Landing.tsx` now consumes these tokens — no raw palette classes remain. The
`@theme` block above is live in `src/index.css`, and Inter + Poppins load from `index.html`.

## Interaction and integration acceptance

Shared loading states keep navigation, filters and focus stable. Use shaped
skeletons when layout is known, a startup spinner otherwise, and retain matching
cached data on background refresh. Distinguish pending, empty, missing and failed;
announce pending work, respect reduced motion and offer local retry. Submit
progress stays on its initiating action and failures retain the draft.

Before calling a screen ready, check direct refresh, session expiry, slow/failing
requests, rapid record/tab changes, duplicate submits and uncertain-save retry.
Use synthetic deterministic fixtures including long Hindi/English names, large
amounts, fractional quantities and zero values. Test keyboard-only, narrow/short
viewports, large text/zoom and populated tables. A mock pass is not live acceptance.

For dialogs/popovers/toasts, verify actual hit targets at a valid viewport, not
only screenshots. Test close/backdrop/Escape, focus restore, reopening state and
overlapping controls. A modal dialog outranks outside popovers; put a toast that
needs interaction inside the modal's outlet. Keep modal computed positioning
fixed; a utility `relative` class can break it. Contain animated overflow to avoid
transient scrollbars. Use the existing shared unsaved-change semantics.

For future cashier screens, preserve the focus path through item search,
quantity/discount, customer and payment. A command registry should supply menus,
shortcuts and help with the same availability/permission rules; aliases must not
execute scripts or bypass confirmation. Resolve scanner/barcode input deliberately
and ignore IME composition in global shortcuts. Proposed shortcuts require testing
against browser/OS/accessibility conflicts before becoming defaults.

Separate saved document, sync, payment, fiscal and print statuses. A rejected sale
after cash collection, unknown payment, return limit, printer failure or stale rule
needs an actionable recovery state rather than a generic error. Reprinting retries
the same saved document; it never reruns checkout. These are future workflow
acceptance requirements, not a claim that counter/recovery modules are complete.
