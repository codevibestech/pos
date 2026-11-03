# POS Monorepo Reviewed System Blueprint

> Root AGENTS.md/CLAUDE.md and docs/shared-code.md govern this document.
> Earlier browser offline billing/write queues and local tax-helper guidance
> are superseded: web is back-office with offline reading only. Offline-first
> billing belongs to desktop/mobile. Use @pos/domain for money, @pos/contracts
> for portable schemas, @pos/api-client for transport and @pos/ui for common UI.

## Architecture review and corrected execution plan

**Version 4.0 | 28 October 2026**

## Purpose and delivery decision

Complete the web interface using the existing monorepo, current folder structure and approved fixture scenarios. Integrate APIs, durable offline storage and cross device synchronization after the static interactive UI is reviewed. Define shared contracts during UI development so integration can proceed without avoidable screen rework.

| Owner | Primary application responsibility |
| --- | --- |
| You | Web app and browser user experience |
| Developer 2 | Desktop app and desktop integrations |
| Developer 3 | API and mobile app |

## Review verdict

The previous blueprint is a useful UI planning baseline but leaves production financial behavior underspecified. This revision preserves UI first delivery and adds a bounded pilot, orthogonal states, reconciliation after rejected cash sales, refund limits, payload bound idempotency and upgrade gates. Proposed decisions require named approval; they are not implemented fixes.

## How to use this blueprint

Sections 1 to 12 describe the current baseline, ownership, folders and UI phase. Sections 13 to 19 break down the seven requested features and distinguish UI work from integration work. Sections 20 to 24 define integration and operations. Sections 25 to 30 contain 14 prioritized findings, explicit corrections, financial states, offline permissions and a decision register. Read the review findings first.

Use the screen backlog and fixture checklist for daily web work. Keep cross app contracts and approved decisions in repository documentation. The full offline and financial acceptance requirements apply to the integrated release, not to the static UI milestone.

## Contents

- [1 Project direction and current baseline](#section-1)
- [2 Three developer ownership model](#section-2)
- [3 Monorepo layout and package boundaries](#section-3)
- [4 Web folder structure using the current repository](#section-4)
- [5 Routes navigation and shell completion](#section-5)
- [6 Static interactive UI scope and definition of done](#section-6)
- [7 Mock service boundary and integration preparation](#section-7)
- [8 Screen backlog for the web owner](#section-8)
- [9 Design system reusable components and responsive behavior](#section-9)
- [10 Shared work coordination and repository rules](#section-10)
- [11 Documentation structure and sharing process](#section-11)
- [12 Delivery order and phase gates](#section-12)
- [13 Offline first web application](#section-13)
- [14 Keyboard driven software](#section-14)
- [15 GST and Non GST invoicing](#section-15)
- [16 Inventory management](#section-16)
- [17 Mobile and desktop synchronization](#section-17)
- [18 Fast counter billing](#section-18)
- [19 Custom shortcodes](#section-19)
- [20 Integration contracts and platform adapters](#section-20)
- [21 Quality gates for UI integration and release](#section-21)
- [22 Security observability and support](#section-22)
- [23 Decisions to close and immediate next work](#section-23)
- [24 References and validation notes](#section-24)
- [25 Architecture review findings and corrective actions](#section-25)
- [26 Financial states and domain invariants](#section-26)
- [27 Offline action policy and operational flows](#section-27)
- [28 Financial consistency data model and reporting](#section-28)
- [29 Build deployment and compatibility controls](#section-29)
- [30 Corrected execution order and decision register](#section-30)

<a id="section-1"></a>

## 1 Project direction and current baseline

### What this plan delivers

Complete the web application's static interactive UI first, then connect production APIs and platform services in a separate integration phase. The monorepo contains web, desktop, mobile and API applications. Three developers work in parallel: you own web, one developer owns desktop, and one developer owns API plus the mobile app. Shared package changes need coordinated review because they affect more than one application.

The existing screenshots show an implemented sidebar and app shell, with the dashboard body still a placeholder. Preserve that progress and extend it into complete page flows. Current visual direction is a light workspace, white rounded sidebar, green primary action and pale green active navigation. Use this as the working visual baseline rather than the earlier navy sidebar proposal.

### Scope of the baseline

The visible repository has apps/api, apps/desktop, apps/mobile, apps/web, packages/domain and packages/ui. Root files include package.json, pnpm-lock.yaml, pnpm-workspace configuration, tsconfig.base.json and turbo.json. The web screenshot shows a Vite development server and TypeScript TSX files. Treat package versions, router, desktop runtime, mobile framework and package contents as decisions to confirm from repository files before implementation changes.

The web URL is /app/dashboard. Navigation includes Dashboard, Parties, Items, Sales, Purchases, Reports, Cash and Bank, E Invoicing, Automated Bills, Expenses and Settings. These visible modules are a discovery inventory, not the first release commitment. The proposed bounded pilot and decision gate in Section 25 determine which screens are required now. The shell being visible does not establish that permissions, billing, local database or synchronization are implemented.

### Two separate definitions of completion

UI completion means approved layout, responsive behavior, keyboard navigation, form interactions, fixture scenarios and all specified interface states. Integrated completion adds real authorization, durable persistence, server validation, financial correctness, payment evidence and cross device recovery. A working fixture demonstration must never be counted as production offline or sync acceptance.

<a id="section-2"></a>

## 2 Three developer ownership model

### Developer assignments

Web developer is you. You own apps/web, browser layouts, page composition, web routing, responsive behavior, keyboard UX, UI fixture scenarios and browser adapters during integration. You coordinate visual requirements for packages/ui and propose shared domain needs without imposing browser dependencies on other apps.

Desktop developer owns apps/desktop, its application lifecycle, packaging, desktop storage adapter and platform integrations such as printing or peripherals. Whether desktop embeds the web renderer or has its own renderer must be explicitly decided. Reuse web pages only if that application model is approved; do not assume an embedding technology from the folder name.

API and mobile developer owns apps/api and apps/mobile, API contracts, authentication, authoritative validation, persistence, server synchronization endpoints and mobile specific flows. Their combined workload is a delivery dependency: schedule contract reviews early and prioritize endpoints needed by the first integrated web slice.

### Shared ownership and reviews

Assign the API and mobile developer as initial maintainer of shared domain contracts, with web and desktop review for consumer changes. Assign you as initial maintainer of browser compatible UI primitives, with desktop review when used there. These are proposed coordination roles for agreement, not a reassignment of application ownership.

The author of a shared change adds compatibility notes and consumer checks. One affected developer reviews a routine shared change; all affected owners approve breaking changes to financial types, commands or synchronization contracts. Each application owner owns adapting their consumer. Avoid having three developers edit the same shared component without a named lead for that task.

### Parallel work during static UI

You build web screens and fixtures. Desktop developer establishes the renderer boundary and tests desktop navigation and printer interface assumptions with mocks. API and mobile developer defines contracts and representative payloads while developing mobile UI and API foundations according to their capacity. Live API integration is deferred; contract design is permitted and prevents incompatible mock shapes.

<a id="section-3"></a>

## 3 Monorepo layout and package boundaries

### Existing layout to preserve

```text
pos/
  apps/
    api/
    desktop/
    mobile/
    web/
  packages/
    domain/
    ui/
  package.json
  pnpm-lock.yaml
  pnpm-workspace.yaml
  tsconfig.base.json
  turbo.json
```

Keep these application boundaries. Do not reorganize the repository merely to match a generic blueprint. Inspect existing exports and workspace names before selecting imports or commands. Names such as @pos/domain below are illustrative until matched to the actual package manifests.

### packages domain

Keep platform neutral business vocabulary, money primitives, invoice and stock types, pure calculations, command schemas and shared rule fixtures here when there is demonstrated cross app use. This package must not import React, DOM APIs, IndexedDB, desktop bridges, native mobile APIs, ORM models or server secrets.

Define transport DTOs separately from internal domain objects when their lifecycles differ. With only two current shared packages, a documented contracts folder within packages/domain can be a starting point; create a separate contracts package later only if dependency ownership justifies it. Pure calculations are shared; authoritative validation remains on the API.

### packages ui

Share stable React DOM primitives and tokens between web and a compatible desktop renderer. Do not assume React DOM components work in a native mobile renderer. Mobile may share token values or design specifications while implementing native controls. If desktop uses a different renderer, share design decisions and domain behavior rather than forcing component reuse.

Keep business screens, application routing, API calls and persistence out of generic UI. A Button or Dialog can be shared; a web SalesInvoicePage belongs to apps/web unless both owners establish an explicit shared renderer package. Introduce new packages only after a real shared consumer exists.

### Dependency rules

Apps can depend on approved packages. Packages cannot import app internals. Applications must not import source files directly from sibling apps. Use declared package exports. Keep runtime adapters inside their owning apps until a proven shared abstraction exists. Root workspace configuration and lockfile changes require coordination across developers.

<a id="section-4"></a>

## 4 Web folder structure using the current repository

### Existing web tree

```text
apps/web/
  docs/
  public/
  src/
    assets/
    components/
    config/
    db/
    hooks/
    pages/
    services/
    types/
    utils/
    App.tsx
    config.ts
    index.css
    main.tsx
  template/
  .env.example
  CLAUDE.md
  index.html
```

Use the current pages based layout. A new features directory is optional and is not a prerequisite for completing UI. The contents and purpose of template and db are not established by their names; inspect before modifying. Keep reference templates out of production imports unless deliberately adopted.

### Proposed additions inside the existing folders

src/components/ui contains web specific primitives that are not already provided by packages/ui. src/components/layout contains AppShell, Sidebar, PageHeader and content layout. src/components/business contains stable shared selectors and invoice display patterns. Avoid maintaining duplicate Button implementations in the app and shared package.

Group pages by module, for example pages/dashboard, pages/parties, pages/items and pages/sales. A module can contain its page components, local forms, view models and tests. Keep page specific hooks beside the page or module; src/hooks contains genuinely cross page hooks only.

Add services/ports for interfaces and services/mock for fixture implementations during UI work. Add services/api and services/local only during integration when needed. Keep db for browser schema, migrations and IndexedDB access; UI pages must not access it directly. Pure business types come from the domain entry point. Wire DTOs and command schemas use an explicit contracts entry point with separate ownership. Web types cover view models and browser specific shapes. Domain calculations must not depend on transport schemas.

### Configuration and naming

Keep main.tsx for application bootstrap and App.tsx for providers, shell composition and routing orchestration. Keep index.css for global styles and token setup. Choose one responsibility for src/config.ts and another for src/config, such as typed environment parsing versus navigation and feature configuration. Avoid duplicate settings with different values.

Use PascalCase for components and types, use prefixes for hooks and descriptive names for commands. Keep money, date and validation helpers centralized. Do not place broad business logic into utils merely to make imports convenient.

<a id="section-5"></a>

## 5 Routes navigation and shell completion

### Navigation plan

Preserve /app as the current authenticated UI prefix. Proposed child routes are /app/dashboard, /app/parties, /app/items, /app/sales/invoices, /app/purchases, /app/reports, /app/cash-bank, /app/e-invoicing, /app/automated-bills, /app/expenses and /app/settings. Confirm existing router behavior before adding these routes. Use stable IDs for detail routes and query parameters for shareable filters.

The Sales menu opens its approved child routes; do not leave a chevron without expandable content. The Create Sales Invoice action opens the new invoice flow. Its adjacent dropdown lists only defined quick actions. Sidebar selection follows the current route, including detail and create subroutes.

### Complete the current shell

Keep the user identity panel, primary action, grouped navigation and persistent Settings placement. Long names and phone numbers must wrap or truncate safely. Demonstrate long navigation lists and short viewport heights without hiding Settings or creating overlapping scroll prompts. Scroll indicators must reflect actual overflow.

On smaller screens, use a drawer or another deliberately designed compact navigation. Main content must not disappear behind an overlay. Dialogs restore focus to their trigger; Escape and visible close actions work. Decide whether the content region or whole page scrolls and apply the same rule consistently.

### States and permissions in the UI phase

Use mock role profiles to preview restricted and read only views. This models the intended experience; actual security comes during integration. Provide not found, route error and session expired screens. A development scenario switcher may expose fixtures but must be excluded or disabled in production builds.

<a id="section-6"></a>

## 6 Static interactive UI scope and definition of done

### Meaning of static UI

Use deterministic fixture data with working client side interactions. Search, filtering, sorting, pagination controls, forms, validation, dialogs, tabs, holds, cart editing and preview calculations should behave plausibly in the mock environment. Buttons either perform a defined local action or clearly indicate a deferred capability; avoid decorative controls with no behavior.

Network calls, real authentication, production persistence, provider payment verification and actual multi device synchronization are outside this phase. Transient in memory mock state is sufficient unless a deliberate reload persistence demo is required. Do not save realistic customer or payment data in development fixtures.

### Required scenario states

Every page specification names loading, populated, empty, no results, validation error, action in progress, success, recoverable error and forbidden states as applicable. Billing adds offline, unsynced, rejected, payment pending and print failure previews. These are controlled simulations with distinct development labels, not claims that production recovery is implemented.

Use consistent fixture IDs and relationships so a party links to its invoices and a sale links to the right items. Include long names, large amounts, fractional quantities, zero values and a large data scenario. Avoid random data on each render because it makes review and screenshots unstable.

### UI exit checklist

A module passes when its routes, approved visual design, responsive states, keyboard flow, field validation and scenario previews are reviewed. Fixture records use documented domain shapes, the page consumes a service interface and the developer notes unresolved contract assumptions. Type checking and build checks pass with no broken links or unhandled UI errors.

UI approval does not freeze an incorrect business rule. Changes discovered during contract validation require a recorded adjustment and review of affected screens. Production readiness uses the separate integration and financial acceptance gates later in this plan.

<a id="section-7"></a>

## 7 Mock service boundary and integration preparation

### One access path

Pages call feature hooks or controllers that depend on typed service ports. Use an injected mock implementation in the UI phase. Replace it with API or local repository adapters during integration while preserving the page interface where its semantics remain valid. Do not scatter mock arrays or direct fetch calls across JSX.

Example ports are listParties, getParty, saveParty, searchItems, getDashboardSummary, saveDraft and submitSale. Distinguish a UI draft from an immutable finalized invoice. submitSale returns a defined outcome rather than a boolean, so pending, rejected and unknown states remain representable.

### Fixtures and contract alignment

Keep fixture factories and named scenarios under services/mock or a dedicated fixtures folder. Each scenario has stable input, expected state and a reset mechanism. The API owner reviews field names, money units, pagination and error shapes early. Pending decisions live in docs/contracts with an owner and date; do not hide uncertainty in placeholder types such as any.

Map API DTOs to view models in adapters. A server field change should normally affect an adapter and its contract checks rather than every page. Browser local data later uses the same repository boundaries; the final offline architecture may require richer outcomes than an online CRUD service.

### Avoiding premature implementation

Define storage, payment, sync and printer interfaces now, but implement their production adapters in the integration phase. Pure preview calculations can be written and tested during UI work. Do not ship mock success as payment verification, a browser online flag as synchronization or local component state as durable invoice storage.

<a id="section-8"></a>

## 8 Screen backlog for the web owner

### Foundation and dashboard

First finish shell behavior, route mapping, design tokens, shared controls and mock scenario tooling. Replace the dashboard placeholder with a minimal approved landing view, but prioritize parties, items and the complete counter flow before secondary summaries or dashboard polish. Do not invent business metrics or promotional panels unless they are approved requirements.

### Parties and items

Parties needs list, search, filters, create and edit form, details, balances and related transaction navigation. Items needs list, category filters, product or service distinction, pricing and tax fields, barcode and shortcode fields, stock view and item details. Confirm required fields and permissions through specifications; fixture displays are not the final API schema.

### Sales and counter

Build invoice list and detail, new counter billing, item lookup, editable cart, customer selector, totals, payment dialog, hold and resume, receipt preview and return flow. Include examples for GST and approved Non GST document modes, partial payment, rejected offline sale, unknown payment and manager approval. Returns and refunds default to online authorization as defined in Section 27. Complete the keyboard happy path before polishing secondary dashboard details.

### Remaining visible modules

Purchases needs list, entry and detail with stock receipt previews. Reports needs approved report selection, filters, totals and empty states. Cash and Bank needs account lists and transaction views. Expenses needs list, entry and category selection. E Invoicing needs eligible, pending, registered and failed status previews. Automated Bills needs upload, processing, review and failure states. Settings needs business, user permissions, invoice, tax, shortcuts, aliases and device preferences as scoped.

### Backlog record format

For each screen record route, owner, priority, design link, fixture scenario list, expected commands, dependent contract and UI approval status. Mark modules outside the first release as deferred in navigation and backlog rather than counting a placeholder as complete. Integrate in vertical business flows after the static UI gate.

<a id="section-9"></a>

## 9 Design system reusable components and responsive behavior

### Shared foundations

Agree tokens for green brand actions, neutral surfaces, typography, spacing, focus rings, border radius and semantic status colors. Reuse the visual baseline already built. Define Button, IconButton, Input, Select, Checkbox, Modal, Drawer, Tabs, Badge, Skeleton and EmptyState once at the appropriate shared or web layer.

Business patterns include PartySelector, ItemSearch, InvoiceLineTable, InvoiceTotals, PaymentSummary, SyncStatus and ReceiptPreview. Keep their domain behavior explicit. Do not create an excessively configurable universal form or table to cover every business case.

### Tables and forms

Tables need stable row keys, column sizing, numeric alignment, accessible sort controls and deliberate small screen behavior. Use contained horizontal scrolling or a designed card layout without causing whole page overflow. Forms need visible labels, required indicators, retained values after errors and inline validation with focus on the first invalid field.

### Responsive and accessible review

Use desktop as the primary counter layout while supporting agreed tablet and phone widths for web. Responsive web does not replace the separate mobile app. Test short heights, long lists, large text, keyboard focus, dialog overflow and zoom. Do not communicate offline, paid or failed status only through color.

<a id="section-10"></a>

## 10 Shared work coordination and repository rules

### Change workflow

Keep tasks small and scoped to an application or a named shared package. Use branches and pull requests with purpose, affected apps, screenshots for visual changes, contract changes and checks performed. Shared changes identify the maintainer and consumer migration steps. Record the agreed branch naming and merge process in the repository contribution guide.

Use the existing workspace manager and lockfile consistently. The screenshot shows npm run dev alongside pnpm workspace files. Running an existing script this way is not inherently a problem. Agree a single dependency installation policy and authoritative lockfile before adding dependencies. Check actual scripts and workspace package names before writing filtered build commands. Do not introduce a second lockfile accidentally.

### Integration coordination

Maintain a simple dependency board with contract ready, UI ready, adapter ready, integrated and accepted statuses. API and mobile work has one owner, so identify endpoint readiness before promising integration dates. Desktop confirms whether it reuses the web renderer before shared page extraction is attempted.

Keep a weekly or milestone based shared review of contract changes, UI decisions and blockers. Resolve routine app local choices within that app. Changes to money precision, tax behavior, invoice states, permissions and stock movement rules require cross owner agreement and traceable fixtures.

<a id="section-11"></a>

## 11 Documentation structure and sharing process

### Root and web documentation

Use root docs for cross app information such as architecture, ownership, domain vocabulary, API contract index, decisions, release policy and environment guidance. Use the existing apps/web/docs for route inventory, screen specifications, component conventions, keyboard map, fixture scenarios, UI review evidence and the web integration checklist.

Proposed root documents are docs/README.md, docs/architecture/monorepo.md, docs/ownership.md, docs/contracts/README.md, docs/decisions, docs/domain and docs/releases. Proposed web documents are apps/web/docs/README.md, routes.md, ui-checklist.md, scenarios.md, shortcuts.md and integration-plan.md. These are recommendations; preserve equivalent existing documents rather than duplicating them.

### Specification template

Each feature record includes purpose, owner, status, scope, screens, permissions, keyboard flow, fields and validation, fixture scenarios, contracts, offline states, conflict rules, dependencies and acceptance checks. Distinguish UI acceptance from integration acceptance. Link the same record from its task and pull request.

Architecture decisions contain context, options, chosen rule, consequences, owner and approval date. Word files are review snapshots. The repository docs index identifies the maintained source. Share read only published copies if convenient while keeping code linked specifications versioned with implementation.

### Handoff evidence

At UI handoff provide screen routes, screenshots at agreed widths, fixture scenarios, working keyboard demo, known design questions, service port definitions and an integration dependency list. Never include secrets or customer exports. A screen marked UI ready still needs endpoint, persistence and business acceptance evidence before release.

<a id="section-12"></a>

## 12 Delivery order and phase gates

### Phase A Current baseline and UI foundation

Inventory the existing web files and reusable packages, confirm routing and renderer assumptions, document ownership, finish shell and tokens, and establish mock service ports. Agree provisional domain shapes with the API owner without connecting live endpoints. Exit with approved shell behavior and a screen backlog.

### Phase B Static interactive web UI

Complete the shell and minimal dashboard navigation, then parties, items and the full counter flow with its exception states. Prioritize cashier validation before dashboard polish. Build only the remaining modules included in the approved pilot scope. Preview all required error, offline and sync states with fixtures. Desktop and mobile owners work on their platform UI and interfaces independently with shared design and domain decisions.

### Phase C UI review and integration preparation

Review all required routes, responsive layouts, keyboard flows, forms and scenario states. Freeze a reviewed contract baseline and list remaining API dependencies. Approve numbering, tax, stock, payment and offline policies before production adapters are built. Offline production engineering is deferred to integration, while its UX and contract requirements are established during UI work.

### Phase D Integrate one complete business flow

Start with catalogue and party reads, then a persistent draft and a cash sale. Add browser storage, outbox and server idempotency together with recovery checks. Connect stock, printing and synchronization for that same flow. Expand to verified digital payment, returns, purchases and reports only after the first slice is reliable.

### Phase E Cross platform verification and rollout

Test web with desktop and mobile using the same tenant and domain fixtures. Verify concurrency, number uniqueness, financial calculations and recovery. Pilot a limited set of counters, monitor failures and expand through approved gates. UI completion and integrated release are separate milestones with separate signoff.

<a id="section-13"></a>

## 13 Offline first web application

### UI phase and integration phase

Build offline, reconnecting, pending queue, rejection and recovery screens with named fixture scenarios. Define repository and outbox interfaces without claiming real durable offline support. During integration implement storage, service worker, sync and crash recovery, then run the production acceptance cases below.

### Purpose and supported behavior

Keep an already provisioned counter usable during network interruptions. Cache the application shell and a scoped catalogue, parties, prices and approved tax settings. First login, device enrollment and initial download need connectivity. Distinguish Offline, Reconnecting, Syncing and Up to date. Server reachability must be checked independently of the browser network flag.

### Storage and checkout flow

Use a service worker for versioned static assets and IndexedDB for business records. Sensitive authenticated API responses require a reviewed caching policy; they must not enter a generic offline response cache. Screens read local repositories. Persist cart drafts after meaningful edits. Checkout must atomically save the frozen invoice, stock movement and durable outbox command in one local database transaction. Show local success only after commit. Local success is separate from server acceptance and payment verification.

Every operation has a stable unique ID, tenant scope, device ID, schema version and payload. Maintain pending, sending, acknowledged, rejected and needs review states. Retry transient failures with capped backoff and jitter. After a timeout, resend the same operation ID or query its status. Never create a new invoice just because the acknowledgement was lost.

### Recovery and boundaries

Browser storage may be evicted or cleared. Request persistent storage where supported, monitor quota and fail checkout safely when writes fail. Never delete unsynchronized bills to free space. A server backup cannot recover a bill that never reached the server. Define a protected local recovery export and idempotent recovery import.

Resume synchronization on launch, foreground, server reachability and manual retry; background synchronization is optional. Keep failed operations visible with actionable recovery. Migrate the local database transactionally and defer application activation during active checkout. Logout and business switching must preserve or explicitly resolve pending work.

### Acceptance and decisions

Test offline reload after provisioning, crash after commit, lost server response, quota exhaustion, interrupted migration and reconnect after a long outage. Within the idempotency contract each accepted sale must yield one financial effect and its intended stock movements. Network delivery itself may repeat. Section 25 adds payload identity and restored device replay rules. Approve maximum outage duration, local retention, permitted offline actions and offline authentication expiry before implementation.

<a id="section-14"></a>

## 14 Keyboard driven software

### UI phase and integration phase

Implement command registry, focus order, help overlay, dialog behavior and mock billing shortcuts during static UI. Integration adds real permission outcomes and action availability without changing shortcut semantics. Keyboard usability should be demonstrated before the UI phase is approved.

### Central command registry

Represent each action with command ID, label, scope, binding, permission, availability predicate and handler. One registry drives shortcuts, menus, command palette and help. Keep feature handlers outside generic UI components. The backend must enforce the permission regardless of how a command was invoked.

Proposed bindings for validation are Alt+N for new bill, Alt+S for item search, Alt+P for payment and Alt+H for held bills. Escape closes the current dismissible layer. Browser, operating system, accessibility and input method conflicts must be tested before approving defaults. Provide visible buttons and configurable alternatives.

### Focus and input behavior

Define the focus path through item search, quantity, discount, customer and payment. Enter selects a result only in its active context; it must not unexpectedly finalize payment while editing another field. Preserve native text editing shortcuts, ignore composition events and avoid global handlers that steal normal typing.

Dialogs trap focus and restore it to the trigger. Validation moves to and announces the first error. Scanner input should support a configured prefix and terminator rather than relying only on timing. Recover focus after a scan, line removal, payment cancellation and receipt completion.

### Configuration and acceptance

Resolve commands by active modal, active screen and then global scope. Detect conflicting bindings before saving. Permit user overrides within administrator locked rules and offer reset to defaults. Help and tooltips show the resolved current binding.

A cashier must complete search, add, quantity edit, hold, resume, cash payment and print without a mouse. Test alternate layouts, hardware keyboards on mobile, scanner bursts, nested dialogs, screen readers and visible focus. Build the registry and focus model before individual teams invent their own handlers.

<a id="section-15"></a>

## 15 GST and Non GST invoicing

### UI phase and integration phase

Build GST and approved Non GST form modes, validation, totals breakdown, status labels and receipt previews using finance reviewed examples. Integration connects authoritative calculations, tax configuration, final numbering and any required IRP workflow. Mock totals and mock IRNs must never be presented as verified financial output.

### Business model and ownership

Model seller registration, document type and line tax category separately. Non GST is not a universal zero tax toggle: unregistered sellers, exempt supplies, nil rated supplies and non GST supplies need distinct business rules. A finance or tax owner approves supported combinations, required fields, tax effective dates and place of supply rules.

For transactions requiring e invoicing, track IRN and signed QR status separately. An offline record cannot be displayed as a completed compliant e invoice while required registration is pending. Applicable thresholds, deadlines and issuance restrictions must be checked against current official rules and enforced through approved backend policy.

### Calculation pipeline

Capture seller and buyer snapshots, relevant GST identifiers, address, item description, HSN or SAC where applicable, quantity, unit, price basis, discounts, tax components and totals. Use fixed decimal arithmetic or scaled integers with explicit precision for rates and fractional quantities. Define discount allocation, taxable base, component rounding and final round off in one versioned calculation contract.

Frontend previews and backend validation use shared calculation fixtures. Snapshot the rule version and item and party data when finalizing. A mismatch becomes a reviewable rejection; it must not silently change an already issued invoice. If cash or goods already changed hands, preserve the incident and route it to the authorized reconciliation flow in Section 25 rather than deleting the sale or asking for another payment. Include tax inclusive and exclusive prices, mixed categories and returns using the original tax basis.

### Numbering and corrections

Choose either server assigned final numbers with offline provisional receipts, or approved preallocated device series with durable counters and reconciliation. Independent disconnected devices must not generate the same shared sequence. Keep internal UUIDs separate from printable numbers and enforce the approved uniqueness scope on the backend.

Final records are immutable under normal editing. Corrections follow the authorized cancellation, return or credit note workflow with reason and audit history. Specify year rollover, exhausted allocations, void numbers and reprint handling before release.

### Acceptance

Finance approves expected outputs for fractional quantities, line and invoice discounts, tax categories, rounding boundaries, returns and numbering scenarios. Test duplicate replay and server calculation disagreement. Rates, thresholds and document requirements are controlled configuration with named ownership, not scattered frontend constants.

<a id="section-16"></a>

## 16 Inventory management

### UI phase and integration phase

Build item, stock movement, receiving, transfer, count and low stock views as included in release scope. Simulate contention and stale stock warnings. Integration adds the authoritative ledger, availability rules and reconciliation; displayed fixture stock is not a live inventory guarantee.

### Catalogue and stock ledger

Separate products from services. Products need stable item ID, SKU, barcode aliases, unit, category, active status, price version and tax category. Track stock per business and location. Add batch, expiry, serial number and unit conversion workflows only when required by the trade and fully specified.

Use an append only movement ledger for opening stock, receipts, purchases, sales, returns, transfers, adjustments and reversals. Each movement records ID, item, location, quantity delta, unit, source document, operation ID, actor, time and reason. Derive balances from accepted movements; do not overwrite a shared balance from a stale client.

### Operational workflows

Receiving creates an inbound movement linked to a purchase or receipt. Transfers have linked dispatch and receipt states with stock in transit. Physical counts compare a count snapshot with subsequent movements before posting an authorized adjustment. Returns distinguish sellable, damaged and quarantined stock.

Resolve exact barcodes before text search. Prevent duplicate active barcode mappings within the chosen scope. Low stock thresholds are location specific. Imports require field mapping, validation preview, duplicate policy and a clear partial failure contract.

### Concurrent and offline behavior

Offline stock equals the last known synchronized position plus local pending changes; show freshness. Strict prevention of overselling requires online reservations or an approved partition of stock allocations across devices. Otherwise approve a negative stock and reconciliation policy explicitly. Disconnected devices cannot guarantee a globally exact live stock count.

Centralize availability checks, unit conversion and movement generation for sales, purchases and reports. Rejected sales must remain visible and reverse only their own local projection through a controlled workflow. Keep valuation and quantity concepts separate; the finance owner selects costing policy if valuation is included.

### Acceptance

Test two counters selling the last unit, repeated movement replay, damaged returns, purchase returns, stock counts during sales, interrupted transfers, conversion precision and rebuilding balances from the ledger. An inventory owner approves negative stock, adjustment permissions and reconciliation procedures.

<a id="section-17"></a>

## 17 Mobile and desktop synchronization

### UI phase and integration phase

Build device list, last sync status, pending count, errors and conflict resolution layouts with fixtures. Integration adds enrollment, cursors, push and pull, authorization and device lifecycle. A simulated Sync now button only demonstrates the intended state transitions.

### Device enrollment and initial download

Enroll devices under a business, branch and location. Identify users separately from devices. Download a consistent scoped snapshot with cursor and dataset version. Apply deltas transactionally and advance the cursor only after local commit. Synchronize deactivation through tombstones so deleted records do not reappear.

The backend is authoritative for accepted cross device state; the local database is the current device working store. Push notifications and sockets trigger a durable pull rather than replacing it. A missed notification must be recoverable through the change feed.

### Synchronization contract

Push commands with operation ID, aggregate ID, base version, device identity, schema version and payload. Server authorization verifies tenant scope; a client supplied tenant ID is not proof of access. Return per operation status, authoritative version and normalized error code. Preserve dependencies such as a new party referenced by a new invoice.

Commit the deduplication result with the business transaction. Retain it for the supported replay horizon. Expired devices need a safe rebootstrap policy. Use server ordering and versions rather than device wall clocks. Cursor expiration must trigger a resnapshot that preserves unsent local operations.

### Conflict and concurrency rules

Draft invoices use optimistic concurrency and explicit review. Finalized invoices accept authorized correcting commands only. Inventory merges uniquely identified movements. Payments reconcile by provider reference and verification state. Catalogue and party edits use version checks; only explicitly independent fields may merge automatically. Simple preferences may use a documented last accepted update rule.

Use one local queue coordinator or a lease with expiry and fencing. Prevent multiple tabs finalizing the same cart. Revocation blocks future server operations, but immediate revocation on a disconnected device is impossible; offline capability grants therefore need expiry and risk restrictions.

### Acceptance

Test out of order batches, duplicate operations, conflicting edits, clock skew, crash during pull, expired cursor, revoked device and resnapshot with unsent invoices. Show pending count, last successful synchronization time, failures and Sync now. Never show Up to date while unresolved operations remain.

<a id="section-18"></a>

## 18 Fast counter billing

### UI phase and integration phase

During static UI complete search, scan simulation, cart editing, hold and resume, customer selection, payment dialog and receipt preview. Use in memory service fixtures and label demo payment outcomes. Integration adds durable checkout, real stock effects, verified payments and actual printing capabilities.

### Cashier journey

Open a shift and confirm location, device and printer readiness. Focus item search. Add by barcode, SKU, name or shortcode. Show unit, price and stock freshness. Merge duplicate lines only when price, tax, unit, batch and discount semantics match. Persist holds and drafts, and support customer selection and permitted discounts without interrupting the keyboard flow.

Cash payment calculates change from tendered value. Split payments track each tender and the remaining balance. Card and UPI distinguish initiated, pending, verified, failed and unknown. A cashier clicking Paid or displaying a static QR code is not proof of settlement. Offline digital payment capabilities require a separately approved provider contract.

### Checkout and printing

Validate cart, authorization, tax version, number allocation and storage health. Freeze the checkout payload and operation ID. Commit local invoice, stock effects and payment intent atomically where applicable. Guard duplicate clicks, keyboard repeats and multiple tabs; backend idempotency is mandatory.

Printing follows durable document creation. Printer failure retries printing the same invoice rather than rerunning checkout. Preserve the invoice snapshot and record reprints. Browser printing usually opens a system dialog; silent thermal printing and cash drawer integration require a vetted bridge or supported platform integration. Test actual receipt widths and devices.

### Performance planning

Proposed p95 targets on agreed reference hardware and a representative local catalogue are search below 150 ms, add to cart below 100 ms and durable local checkout below 500 ms excluding external payment and printing. These are validation budgets, not measured claims. Record catalogue size, device, browser and methodology with results.

Use local lookup indexes, incremental rendering and stable cart updates. Avoid network requests on every keystroke. Never sacrifice durable writes to make the success animation appear faster.

### Acceptance

Run scanner based simulations with fractional quantities, held carts, app reload, offline cash, payment unknown status and printer failure. Shift close separates expected cash, counted cash, variance and unresolved payments. A complete cash sale and recovery demonstration is the first delivery milestone.

<a id="section-19"></a>

## 19 Custom shortcodes

### UI phase and integration phase

Build alias list, create and edit forms, scope selection, collision preview, import preview and a mock resolver in the billing flow. Integration adds uniqueness enforcement, permissions, versioned distribution and audit history. Use synthetic fixture imports rather than real business exports.

### Purpose and resolution

Separate product aliases from action aliases. MLK may map to a product; an explicitly prefixed action may invoke a registered command. Context and prefixes must prevent item entry from unexpectedly triggering a destructive action. Aliases are data, never executable scripts.

Choose business, branch and user scopes with documented precedence. A proposed lookup order is exact barcode, explicit action prefix, exact product alias, SKU and text search. Validate this with real scanner data. Ambiguous units or variants should display a choice rather than silently selecting one.

### Configuration and administration

Store normalized alias, display value, type, target ID, scope, active status, owner and version. Document case, whitespace and language normalization. Validate length, reserved words, duplicate mappings, inactive targets and barcode collisions. Enforce server uniqueness within scope.

Provide permission controlled create, edit, deactivate, import and export. Imports preview collisions and reject ambiguity instead of overwriting mappings silently. Maintain an audit history and offer help and normal search when no match exists. Aggregate usage reporting should avoid logging sensitive search input.

### Offline behavior and acceptance

Distribute versioned mappings with catalogue changes. Equal versions must resolve identically on all devices. Offline devices use their approved cached mappings; publishing new aliases may require online uniqueness checks. Deactivated targets follow an explicit stale catalogue policy and produce actionable rejections.

Action aliases inherit command permissions, availability and confirmation rules. Test normalization, scope overrides, barcode overlap, stale mappings, duplicate imports, inactive targets and unauthorized commands. Deliver resolver fixtures, administrator UI and cashier help together.

<a id="section-20"></a>

## 20 Integration contracts and platform adapters

### Contract requirements

The API owner supplies versioned contracts for authentication, bootstrap, catalogue, parties, invoice submission, operation status, stock movements, number allocation, change feed, payment verification and device management. Document amount units, quantity precision, timezone, pagination, validation errors, permission errors and retry behavior. Contract fixtures should be consumable by all three application owners.

A FinalizeSale command contains operation ID, invoice ID, device identity and generation, base version, schema version, rule version, numbering allocation and frozen lines and tenders. The server binds the tenant scoped key to canonical payload identity and rejects changed content under the same key. Backend validates tenant, capability, amounts and numbering, then commits financial records, stock effects, audit and deduplication result within its defined transaction boundary. Actual transport names and endpoints are agreed in the API specification.

### Browser desktop and mobile adapters

Web integrates browser IndexedDB, connectivity, service worker and browser print capabilities. Desktop implements its own approved storage and peripheral adapters; it must not import browser persistence unconditionally. Mobile implements its platform specific storage, authentication lifecycle and background behavior. Shared packages contain interfaces and pure domain behavior only where compatible with all consumers.

A browser transaction, backend transaction and external payment are not one atomic transaction. Persist pending or unknown payment status, verify through the API and reconcile idempotently. Do not report payment success merely because a mock screen or native bridge returned a local UI event.

### First integration slice and handoff

API and mobile owner delivers the required read and sale contracts and test environment. You replace the corresponding mock ports with browser repositories and API adapters. Desktop owner validates the same command behavior through the desktop adapter. Complete one cash sale with approved tax fixtures, stock movement and receipt, then disconnect, reload and replay twice. Verify one accepted invoice and one stock effect.

Require contract checks, failure fixtures and clear error recovery before expanding. Expired cursors, stale versions and unsupported command schemas need explicit outcomes. Keep compatibility during rolling client updates and define the maximum supported offline replay horizon.

<a id="section-21"></a>

## 21 Quality gates for UI integration and release

### Static UI acceptance

Review all required routes and fixture states. Verify current green and neutral design consistency, responsive layouts, visible focus, keyboard cash sale, long data handling, form validation and modal behavior. Reset fixture state reliably between demos. Every screen lists the production dependencies still pending. Type check and application build must pass using actual repository scripts.

Use focused component or interaction tests for consequential UI behavior such as cart quantity edits, payment dialog transitions and keyboard focus. Review small visual changes proportionately. Do not build low value tests that only restate implementation details. Capture approved screenshots for the high traffic flows and agreed widths.

### Integration acceptance

Run contract checks, domain calculation fixtures and local transaction tests. Cover offline before checkout, loss after commit, duplicate replay, concurrent tabs, two devices selling scarce stock, stale catalogue, expired numbering allocation, full storage, interrupted migration, revoked session and payment unknown status. Assert invoice count, stock delta, payment state, number uniqueness and operator recovery.

The API owner validates tenant isolation, authorization, authoritative arithmetic, transactional deduplication and data persistence. Web owner validates browser recovery and UI states. Desktop owner validates desktop lifecycle and peripherals. The API and mobile owner also validates native mobile behavior; responsive web testing does not substitute for this.

### Release acceptance

Finance approves calculation and document policy fixtures. Product approves workflows and scope. Each developer signs off their application and shared consumer compatibility. Operations or an assigned developer demonstrates server restore, pending work recovery and device replacement. No unresolved duplicate billing, data loss or cross tenant exposure defect is accepted for release.

Proposed performance budgets remain those in the billing specification and require measurement on representative hardware. Record evidence rather than marking a fixture demo as a performance result. Release notes identify schema compatibility, rollout controls, recovery instructions and any explicitly approved limitations.

<a id="section-22"></a>

## 22 Security observability and support

### Security responsibilities

API enforces tenant, permission and business rules. Each client scopes its local records and exports to the active business and user capability. Define offline authorization expiry and restricted operations; immediate revocation cannot be guaranteed while disconnected. App owners implement appropriate lock, logout, reauthentication and data retention behavior.

Keep provider secrets and server credentials in API infrastructure. Web configuration may contain public endpoints, never secret keys. Protect rendered input, minimize sensitive diagnostic data and restrict recovery exports. Mock scenarios must use synthetic customer and payment details.

### Observability during each phase

During UI work, collect scenario coverage, unresolved contract decisions and interaction review findings. During integration, monitor queue age, rejected operations, storage failures, sync lag, checkout latency, payment reconciliation age and printer failures. Correlation IDs link app errors to server operation status without exposing full financial payloads in logs.

Assign a first responder for web, desktop and API/mobile issues. Shared package failures have one incident lead and affected app owners assist. Support runbooks explain how to inspect and preserve pending work before any reset or upgrade.

### Recovery and rollout

Server backups protect synchronized records. Unsynchronized work requires a separate controlled local recovery process and idempotent import. Test restore drills and device replacement, including outstanding numbering allocations. Do not use clearing browser data as the first troubleshooting step.

Use a limited pilot before wider deployment. App updates must remain compatible with queued commands and local database versions. Define a safe way to disable new writes while preserving pending data and recovery access. Capture post pilot decisions in release notes and shared architecture documentation.

<a id="section-23"></a>

## 23 Decisions to close and immediate next work

### Decisions for the three developers

Confirm whether desktop embeds the web renderer and whether mobile is native or web based. Inspect packages/ui and packages/domain before adding duplicate primitives or types. Agree workspace install commands, package exports, router, permissions, first release modules and shared package review ownership.

During the UI phase agree mock field names, money and quantity precision, invoice statuses, error states and the screen inventory. Before integration approve offline receipt versus final invoice, numbering allocation, tax policy, negative stock, verified payment evidence, offline access expiry, maximum outage, replay retention and recovery owner.

### Immediate web tasks

Finish the current shell overflow, Sales submenu, dropdown actions and small screen navigation. Establish tokens and reuse existing primitives. Create fixture scenarios and typed service ports. Replace the dashboard placeholder, then complete Parties and Items so the counter flow has consistent selectors and representative records.

Build the keyboard counter flow with held drafts, payment previews and receipt preview. Review every required state. Continue remaining modules in the agreed release order. Keep the API owner informed through contract questions and shared fixtures while live integration remains deferred.

### Planning and estimates

Estimate by screen and vertical flow after inspecting existing reusable code. Track UI readiness separately from contract readiness and integrated acceptance. Do not assign calendar commitments from screenshots alone. Account for the API owner's dual responsibility for mobile and backend when scheduling integration work.

This revision retains the current monorepo, web folders and static UI first sequence. Sections 25 to 30 supply the corrected financial model, bounded pilot, action policy and review gates. Their specific corrective rules govern earlier general guidance. The detailed offline, GST, inventory, keyboard, sync, billing and shortcode specifications describe the eventual integrated behavior and the UI states that must anticipate it.

<a id="section-24"></a>

## 24 References and validation notes

### Project reference material

The project baseline is the supplied monorepo screenshot, expanded web folder screenshot and current dashboard screenshot. Visible structures and implemented shell appearance are recorded in this plan. Suggested subfolders, service ports and routes are implementation recommendations to confirm against actual repository contents; collapsed folders and hidden configuration are not evidence of an implemented feature.

### Technical reference points

MDN IndexedDB API explains browser transactional structured storage. https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API

MDN Storage quotas and eviction criteria explains storage pressure, persistence and eviction. A persistent storage request is not a backup guarantee. https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

GSTN e invoicing provides the reference point for current applicability and IRN requirements. Validate tax rules and reporting requirements at implementation and release instead of fixing thresholds in this blueprint. https://www.gstn.org.in/e-invoicing

NIC GST E Invoice describes authentication through the GST system. Offline preparation does not establish successful IRP registration while disconnected. https://www.nic.gov.in/project/gst-e-invoice/

Reference review date 28 October 2026. Financial workflows require the designated business or finance owner's approval. Framework versions, runtime capabilities and package compatibility must be confirmed from the repository before choosing implementation details.

<a id="section-25"></a>

## 25 Architecture review findings and corrective actions

### Review verdict and priority

Version 3 describes many good practices but leaves important rules as future questions. It is suitable for screen planning; it is not yet an executable financial system specification. This revision supplies proposed defaults, precise states and completion evidence while keeping the agreed static interactive UI first sequence. These are blueprint corrections, not claims of repository implementation or stakeholder approval.

P0 means resolve before accepting real financial transactions. P1 means resolve before the affected interface or integration contract is approved. P2 means address before wider rollout. Priorities apply to missing specification and operational controls, not verified code defects. Review scope is the supplied blueprint and screenshots; no source code audit has been performed.

### F01 P1 Scope lacks a bounded first release

Failure case: three developers finish eleven navigation modules, four platform shells and multiple integrations but cannot demonstrate one reliable complete sale. Correction: propose a first pilot containing one business and location, provisioned devices, parties, simple products, cash sales, approved tax modes, receipts, basic stock and sales summaries. Multiple clients still synchronize, but multi location transfers, batch and serial tracking, OCR, advanced accounting and e invoice submission are deferred unless the target business requires them. Do not pilot a business that requires a deferred statutory capability.

Owner: product decision owner with all three developers. Due: before screen backlog approval. Evidence: an included, deferred and excluded scope matrix plus one accepted cashier journey. The sidebar is a discovery inventory, not a commitment to build every module before pilot.

### F02 P1 UI first still has architectural assumptions that affect screens

Failure case: provisional invoice, payment unknown or manager approval is discovered after all screens are declared complete. Correction: approve state vocabulary, offline action policy and representative fixtures before the related screen is signed off. Keep real API integration in the later phase. Architecture discussion and contract examples are allowed during UI work; they do not require implementing production services early.

Owner: you for UI and API owner for contracts. Due: before billing UI approval. Evidence: the same scenario fixture renders consistently in web and the relevant desktop or mobile experience.

### F03 P0 One status cannot describe a financial transaction

Failure case: Paid is used to mean saved, synchronized and payment settled. Correction: separate document lifecycle, replication state, payment state, regulatory status and print status. Section 26 supplies the model and invariants. Owner: API owner with client reviewers and finance approval. Due: before contract baseline. Evidence: a locally committed cash sale can display queued synchronization and failed printing without creating another sale.

### F04 P0 Rejection after cash collection has no complete recovery rule

Failure case: goods leave the counter, cash is received and the server rejects a stale rule or revoked capability; deleting a local bill erases the actual event. Correction: retain an immutable local incident record, cash evidence and original payload. Quarantine it for authorized resolution and keep its provisional stock effect explicitly separate from accepted stock. A correcting command, controlled acceptance or documented reversal links to that record. Never silently edit totals, pretend cash was refunded or instruct the cashier to bill again.

Owner: API and web owners with the business owner. Due: before offline cash pilot. Evidence: rejection simulation preserves cash and stock reconciliation until an authorized resolution is recorded. Offline finalization is disabled for unapproved cases.

### F05 P0 Idempotency lacks payload identity and restored device handling

Failure case: a client reuses an operation ID for changed lines, or a restored device replays an expired deduplication key and duplicates a sale. Correction: bind each tenant scoped key to command type, aggregate identity and canonical payload digest; changed payload returns an explicit conflict. Also enforce unique business document identity and unique movement source keys in storage. Define concurrent in flight behavior and replay retention. Restored devices enroll with a new device generation; stale financial commands enter reconciliation rather than blind resubmission.

Owner: API owner and each persistence adapter owner. Due: before sale endpoint acceptance. Evidence: same key and payload returns the recorded result; same key with different data fails; replay after restore produces no new financial effect. This achieves deduplicated effects under the contract, not a claim of exactly once network delivery.

### F06 P0 Returns and refunds lack cumulative limits

Failure case: two disconnected counters each refund the full value of the same sale. Correction: default pilot policy requires online authorization for returns that consume a global remaining entitlement and for refunds. Validate cumulative returned quantity, previously refunded amount, original tender, restocking disposition and approval. Offline return intake may create a request only, without paying cash or posting a final credit. Distributed refund allocations require a later explicit design.

Owner: API owner with business approval. Due: before return UI signoff. Evidence: concurrent refund requests cannot exceed refundable value; retries reuse one refund operation and provider reference.

### F07 P1 Domain versus transport boundary is ambiguous

Failure case: a browser changes wire DTOs inside packages/domain and desktop or mobile breaks; generic UI gains business repositories. Correction: declare separate domain, contracts and adapters modules with explicit exports. Keep a contracts folder in the existing package initially if dependency direction is clean. Create a separate package only when necessary. Pure domain code must not depend on transport or runtime adapters.

Owner: shared package maintainer with all consumers. Due: before shared exports stabilize. Evidence: dependency checks, separate entry points and consumer compilation. Physical package separation is optional; dependency direction is mandatory.

### F08 P1 Desktop renderer decision and shared page ownership are unresolved

Failure case: desktop duplicates complete billing pages while web builds equivalent screens, or apps import sibling app internals. Correction: record a renderer decision before shared billing UI work. If compatible renderers share pages, introduce a narrowly scoped shared frontend composition package owned jointly, with injected adapters. If renderers differ, share pure domain and contracts only. Keep packages/ui focused on stable presentational primitives.

Owner: desktop owner and you. Due: before duplicate screen implementation. Evidence: one documented architecture and one demonstrated shared or intentionally separate flow. No desktop runtime is selected by this review.

### F09 P1 API plus mobile ownership is a single person delivery bottleneck

Failure case: web UI is ready but API contracts, migrations, payment endpoints and mobile all queue behind one developer. Correction: sequence API capability by vertical flow; add a named secondary reviewer for shared contracts and recovery knowledge, without transferring primary application ownership. Keep at most one active integration slice per owner unless capacity is demonstrated. Use a readiness board and backup runbooks instead of estimating all streams as independent capacity.

Owner: all three developers with one nominated delivery coordinator. Due: planning baseline. Evidence: contract due gates, explicit blockers and a second person able to run the local stack and follow recovery instructions.

### F10 P1 CI and deployment compatibility are advisory rather than enforceable

Failure case: a shared change compiles in web but breaks mobile, or a frontend update cannot replay old queued commands. Correction: Section 29 defines merge checks, compatibility scenarios and migration sequencing. Running npm run dev in a pnpm workspace is not itself a defect; the actual risk is inconsistent dependency installation and divergent lockfiles.

Owner: nominated build maintainer; each app owner verifies their consumer. Due: first shared change and before pilot deployment. Evidence: required checks fail when an affected consumer breaks, and old queued command fixtures remain supported.

### F11 P0 Offline action permissions are not enumerated

Failure case: cached administrator permissions permit refund, price override or tax changes after revocation. Correction: use the action matrix in Section 27, bounded offline grants and server reevaluation. Revocation limits and stale capabilities remain explicit business risks. Owner: API owner and business approver. Due: before offline transaction integration. Evidence: expired grants block new protected writes while preserving recovery access to existing work.

### F12 P0 Customer credit and cash balances have no event model

Failure case: a party balance changes when a payment is retried or a partial invoice is edited; reports disagree with cash close. Correction: either exclude credit sales from pilot or implement a minimal immutable subledger for charges, receipts, allocations, credits and reversals. Cash uses tender received, change given, refunds and authorized drawer movements. Invoice total alone is not drawer cash or settled revenue.

Owner: API owner with finance approval. Due: before balance screens become integrated. Evidence: partial payment, overpayment policy, reversal and replay produce reconcilable balances. Do not call this full accounting or promise a general ledger without a separate specification.

### F13 P1 Prototype latency targets lack a workload definition

Failure case: targets pass with ten records but fail on a real counter. Correction: record catalogue size, barcode count, cart lines, outbox size, client hardware and browser with each performance result. Separate local commit latency from server acceptance and provider settlement. Define an operational storage and queue threshold that blocks additional writes safely when needed.

Owner: each client owner. Due: before performance signoff. Evidence: repeatable p95 measurements on the chosen workload, plus a long session and full storage test. Existing numeric targets remain proposals until the benchmark is approved.

### F14 P2 Recovery goals lack measurable targets

Failure case: backups exist but nobody can say how much accepted data may be lost or how long a counter takes to recover. Correction: define separate recovery point and time objectives for server accepted records and unsent device records. Do not promise zero loss after unsent browser storage is destroyed. Record backup schedule, encryption and access, restore test result and escalation owner.

Owner: named operations lead, which may be one of the developers. Due: before pilot. Evidence: timed restore and device replacement drill with pending transactions. Unaccepted risk is a release blocker, not a documentation footnote.

<a id="section-26"></a>

## 26 Financial states and domain invariants

### Orthogonal state model

Document lifecycle: draft, locally committed, server accepted, corrected or voided through authorized policy. Replication: local only, queued, sending, acknowledged, rejected or review required. Payment attempts: initiated, pending, verified success, failed or unknown. Invoice settlement is separately derived as unpaid, partially paid or paid from confirmed allocations. Cash collection is recorded explicitly and does not require a provider callback. Refunds are their own attempts and allocations.

Regulatory state is not applicable, required and pending, registered or failed as relevant to the approved document mode. Print state is not requested, requested, failed or reprint requested. Browser dialog completion is not proof that paper physically printed. Use printer acknowledgement only where the actual integration supplies it.

Display these dimensions deliberately rather than concatenating every state into one badge. The counter success view explains what is saved, what is pending and what requires action. Never infer server acceptance from printing or payment settlement from a network acknowledgement.

### Required invariants

After local commit the payload is immutable. An amendment is a new command linked to the original. A repeated command with unchanged identity cannot create another invoice, stock effect or refund. Final numbers cannot be reused after cancellation, database restoration or device retirement under the approved numbering policy.

Returned quantity cannot exceed original sellable entitlement after prior accepted returns. Refund allocations cannot exceed the remaining approved refundable amount. Receipt allocations cannot pay two invoices twice. Every cash movement belongs to a session or explicit unassigned reconciliation state. Tenant and location scope are verified on reads and writes.

Do not expose a generic updateInvoice endpoint that bypasses lifecycle restrictions. Define named commands such as SaveDraft, CommitSale, RecordPayment, RequestReturn, AuthorizeRefund and CorrectDocument with their allowed actor, preconditions, resulting events and retry policy. Names are proposed contract vocabulary to finalize jointly.

### Calculation contract decisions

Proposed starting format is currency code plus integer minor units for posted monetary amounts, decimal strings with fixed allowed precision for quantity, rate and unit price, and one approved rounding mode per calculation stage. Validate the final representation with finance fixtures before freezing it. Specify maximum values, negative line policy, discount order, allocation remainder, return reversal and cash rounding separately.

Store instants in an unambiguous timestamp format and document business dates independently. Financial year and shift assignment use configured business rules, not whichever timezone a device happens to use. Device time is evidence, not trusted global ordering.

<a id="section-27"></a>

## 27 Offline action policy and operational flows

### Proposed pilot action matrix

Allowed after provisioning and within a valid bounded grant: read cached catalogue, build drafts, hold a bill, resolve approved aliases and reprint an existing snapshot. Offline cash commit is conditional on approved document mode, numbering allocation, rule freshness, storage health and accepted stock risk. Otherwise save a draft or clearly permitted provisional record.

Require online authorization by default for refunds, global credit limit checks, user and permission changes, tax or numbering changes, device enrollment and stock transfers. Price overrides, large discounts, adjustments and credit sales stay disabled offline unless individually approved with limits and audit evidence. Digital payment status remains pending or unknown until reliable provider verification is available.

Cached prices and tax rules need effective dates, maximum permitted staleness and an explicit rejection policy. A tax rate becoming effective during an outage cannot be solved by silently using the old cached rate. Block affected finalization when no approved valid rule exists.

### Cash session and approvals

Define register, cashier, location and session identity. Recommended pilot rule is one active operator session per register, with explicit handover. Opening float, tender, change, cash in and out, authorized refunds and counted close are separate events. Closing with unresolved transactions must produce a provisional close or remain blocked under a documented policy; pending work cannot vanish when the shift changes.

Manager approval records actor identity, reason, scope, amount limit, transaction binding and expiry. A UI password dialog is not a complete approval protocol. Offline approval, if required later, needs its own bounded credential and threat review. Until then require online approval for protected actions.

### Reconciliation views required in the static UI

Add screens or focused panels for rejected offline sales, unknown payments, return eligibility, refund progress, stock discrepancy, session variance, stale catalogue or rules, number allocation exhaustion and pending client update. Each case shows original evidence, current effect, permitted action, owner and audit history. These are necessary cashier and manager workflows, not optional support dashboards.

<a id="section-28"></a>

## 28 Financial consistency data model and reporting

### Minimum record families

Business, location, register, device generation, user capability, party, item, price version, tax rule version, draft, immutable sale snapshot, payment attempt, payment allocation, return request, refund attempt, stock movement, cash session event, outbox command, operation receipt and audit event. Include only families enabled by the pilot scope, but do not combine incompatible lifecycles into one mutable sale row.

Use tenant scoped uniqueness for invoice identities, operation keys and numbering policy. Link every effect to its source command and every correction to the original event. Separate mutable projections from source records so balances and reports can be rebuilt and checked. Physical database design remains the API owner's implementation decision.

### Reports and freshness

Sales reports distinguish issued documents, accepted records, pending local records, returns and payment receipts. Inventory reports distinguish accepted balance, local pending delta and discrepancy. Party balances derive from approved subledger events where credit is enabled. Show as of time and data scope; never combine one counter's unsynced data with a global total without clear labeling.

Keep an audit trail for financial commands, approvals, exports, configuration and recovery imports. Audit access and retention are controlled. Sensitive payloads need restricted evidence storage rather than unrestricted application logs.

### Event publication boundary

If server commits must trigger change feed, webhooks or background jobs, persist a publication record with the transaction and dispatch it with retries. Consumers deduplicate by event identity. A successful database transaction followed by a failed socket notification must remain recoverable. Start with a modular API and its existing persistence stack; this review does not require microservices, a distributed event broker or event sourcing of the whole application.

<a id="section-29"></a>

## 29 Build deployment and compatibility controls

### Merge checks

Use the agreed workspace installer with frozen lockfile in CI. Check formatting or lint, type checking and relevant domain and contract tests. Compile affected applications and every consumer of changed shared exports. Validate native or desktop packaging in the appropriate build environment. Required checks must be branch protection rules or equivalent repository policy, not an informal checklist alone.

Keep secrets out of build outputs and cache inputs. Declare environment inputs for reproducible cached tasks. Partition preview, staging and production data and credentials. Disable mock service wiring and scenario controls in production, with a build or startup guard that fails visibly if the wrong adapter is selected.

### Compatibility envelope

Publish a capability handshake with supported API and command schemas, client build and storage schema, while preserving access to pending work. Use additive server changes, deploy support for old and new commands, then release clients, migrate and retire support only after the replay window and device reconciliation policy permit it.

Do not automatically activate a new service worker during an unresolved checkout. Define a safe update point and old tab handling. A frontend asset rollback does not undo a forward local database migration. Test old app with new server, new app with old local database and replay of old queued commands after update. Browser and desktop update behavior need separate evidence.

### Security verification

Server tenant authorization must cover operation lookups, change cursors, file downloads, search, reports, deduplication keys and recovery imports as well as ordinary CRUD routes. Authenticate payment callbacks, deduplicate events and reconcile out of order statuses; do not downgrade a confirmed payment solely because a delayed pending callback arrives.

The API owner selects the authentication approach with client review. Review secure cookie or token storage, CSRF where applicable, refresh races, XSS, cache boundaries and authenticated response caching explicitly. Do not cache sensitive API responses with a generic service worker cache rule. Inspect desktop bridge exposure and mobile secure storage according to the chosen runtimes.

<a id="section-30"></a>

## 30 Corrected execution order and decision register

### Immediate corrective work during UI development

First confirm pilot scope and desktop renderer ownership. Write the financial state model, action matrix and calculation examples. Add deterministic scenarios for sale rejection after cash collection, duplicate replay, return limit exhausted, partial payment, unknown provider result and exhausted numbering. Then complete parties, items and the full counter flow; dashboard polish and deferred modules must not delay cashier validation.

Keep production API and offline adapters in the agreed later integration phase. Before that phase starts, run an architecture readiness review with explicit evidence and owners. A mock scenario proves usability only. The later first integrated slice must exercise storage durability, server deduplication, stock, printing and recovery together.

### Decision register and blocking evidence

D01 Product scope and business type: product decision owner, before backlog acceptance. D02 Desktop renderer and shared page owner: desktop and web owners, before shared page work. D03 Financial states and arithmetic: API owner and finance approver, before billing contract. D04 Offline action policy and grants: API owner and business approver, before offline integration.

D05 Numbering and replay retention: API owner with all clients, before cash pilot. D06 Returns, refunds and credit: API owner and finance approver, before affected UI approval. D07 Client upgrade and recovery: all app owners, before pilot. D08 CI, environments and restore objectives: nominated build and operations owners, before deployment.

Each entry records proposed default, selected rule, approver, test fixture, dependent tasks and evidence link. No item is marked approved simply because it appears in this document. Unresolved P0 items block real money operation; unrelated static layout work may continue.

### Review references

AWS Builders Library explains why retry safe APIs need explicit request identity and treatment of changed parameters. The payload digest and restore policies here are project design recommendations. https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/

Chrome Workbox documents service worker waiting and activation flow. The safe checkout update gate is a project requirement. https://developer.chrome.com/docs/workbox/handling-service-worker-updates/

OWASP Multi Tenant Security provides tenant isolation guidance. Apply it to every tenant scoped resource and operational path in this system. https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html

Review date 28 October 2026. The review prioritizes missing decisions and failure behavior in the blueprint; source implementation and actual financial configuration still require their own verification.

