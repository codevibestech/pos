# pos

GST billing and POS product for Indian small businesses.

One product with four faces — a backend, a React Native app, a Windows desktop
app and a browser app — kept in one repository so the logic they share is
written once.

See [the shared-code guide](docs/shared-code.md) for the shared package boundaries,
and the per-app READMEs for platform setup.

## Team quick start — Docker development

Run commands from the repository root: the folder containing this README,
`package.json` and `compose.yaml`.

### 1. Install the tools once

- Docker Desktop on macOS/Windows, or Docker Engine with Compose v2 on Linux.
  Start it before running a development command. On Windows use Linux containers.
- Node.js 22.18 or newer in the Node 22 line (`.nvmrc` selects Node 22).
- pnpm 11.0.0, matching `packageManager` in `package.json`:

```sh
npm install --global pnpm@11.0.0
```

Mobile developers also need Android Studio/Android SDK and a supported JDK for
Android builds, or Xcode on macOS for iOS builds. Docker runs the backend; your
computer/device runs native build tools, emulators and the mobile app. Electron
also opens on your computer, not inside a Linux container.

### 2. Prepare your checkout

After cloning the repository:

```sh
pnpm docker:setup
```

Setup creates one root `.env` from `.env.example` and a unique API JWT secret.
It also migrates/removes legacy per-app env files. Host `pnpm install --frozen-lockfile`
is needed for host tools/tests/native apps; Docker installs its own dependencies.
The backend database is **shared Neon**, not local PostgreSQL. Follow
[Neon setup](docs/neon-development.md) for the one-time maintainer provisioning.
Maintainers can link without overwriting the shared file:

```sh
neon link -y --no-env-pull --org-id org-frosty-fog-88870636 --project-id nameless-flower-42791963 --branch production
neon deploy --no-env-pull
# Optional initial role provisioning: set NEON_ADMIN_DATABASE_URL in root .env.
pnpm neon:configure
```

Other teammates obtain the restricted pooled/direct URLs securely from the
maintainer and put them only in the root .env. Each teammate logs into Neon with
an invited project account to inspect the same data. Never copy the database
owner credential into client apps or use it as the API connection. The optional
NEON_ADMIN_DATABASE_URL field is used only by the provisioning command; normal
API processes receive restricted credentials and clients receive public settings.

### 3. Start the part you work on

| Your work | Command | What runs in Docker | What runs on your computer |
| --- | --- | --- | --- |
| Backend only | `pnpm dev:backend` | API (Neon database) | Editor/API client |
| Backend + React Native | `pnpm dev:mobile` | API (Neon database) | Metro + Android emulator/installed app |
| React Native with iOS simulator | `pnpm dev:mobile -- --device ios` | API (Neon database) | Metro + iOS simulator/installed app |
| Web | `pnpm dev:web` | API + Vite (Neon database) | Browser |
| Windows desktop / Electron | `pnpm dev:desktop` | API (Neon database) | Electron window |
| Database inspection | Neon Console | No local DB container | Shared tables / SQL editor |

For **backend + React Native**, build and install the development client once:

```sh
pnpm --filter mobile run android
# Or on macOS with Xcode:
pnpm --filter mobile run ios
```

These native commands may start Metro themselves. Stop that Metro process, then
use `pnpm dev:mobile` (Android) or the iOS command in the table for daily work.
Open the installed development build. This project uses development builds,
not Expo Go. Rebuild the native app after native dependencies/plugins change.

For a **physical phone**, connect it and your computer to the same Wi-Fi, replace
the example with your computer's Wi-Fi IPv4 address, then run:

```sh
pnpm dev:mobile -- --device phone --host 192.168.1.20
```

This selects the address the phone can reach for both API and Metro. A phone's
`localhost` is the phone itself. Android emulator uses `10.0.2.2`; iOS simulator
uses `127.0.0.1`. The phone option makes the development API reachable on your
LAN; default emulator/web commands bind the Docker API to this computer only.

If you prefer Metro inside Docker too, use `pnpm dev:mobile:docker`, with the same
`--device`/`--host` options. Native compilation and the app still run outside
Docker. Read [the mobile networking details](docs/docker-development.md#react-native-is-still-a-native-app)
before choosing this option; host Metro is the recommended native-debugging path.

The first start downloads/builds the selected images. Later starts reuse the
cache. Commands add the requested services; they do not stop a previous stack.
Run `pnpm docker:down` before switching if you want only the newly selected apps.

### 4. Open, check and stop

| Service | Address |
| --- | --- |
| API documentation / try requests | [localhost:3000/docs](http://localhost:3000/docs) |
| API readiness | [localhost:3000/health](http://localhost:3000/health) |
| Web app | [localhost:5173](http://localhost:5173) |
| Metro | Port 8081; open the installed mobile development build |
| Database | Neon Console; restricted connection URLs in `.env` |

```sh
pnpm docker:status         # running containers
pnpm docker:logs api       # recent backend logs
pnpm docker:logs web       # recent web logs
pnpm docker:logs mobile    # Docker Metro logs/connection URL, if selected
pnpm docker:down           # stop local app containers; Neon data is unchanged
```

Stop host Metro/Electron with Ctrl+C or close the app separately. Stopping Metro
does not stop the Docker backend. The normal stop command never deletes database
data. Existing local volumes are preserved but are not used by the default stack.

### What happens behind your command

1. The root launcher selects the requested service and its dependencies.
2. The migration job connects to the shared Neon database with a restricted role
   using its direct connection URL. No local PostgreSQL service starts.
3. A short migration job creates/updates tables and applies tenant isolation and
   append-only policies. The API starts only after this succeeds.
4. The API becomes ready, then the selected web/Metro service or host application
   starts. Backend-only work does not start web, mobile or Electron.

Your source stays in this checkout. The relevant source folders are mounted into
containers, so ordinary edits reload the running app. Container dependencies are
separate from host `node_modules`. After changing dependencies or an unmounted
configuration file, rerun your dev command to rebuild. Database data lives on
Neon; rebuilding the API does not erase records. Everyone using the same Neon
branch sees the same changes. See the optional local fallback in the Neon guide.

Web requests beginning with `/api` go through Vite's development proxy to the
backend. Web/desktop screens still have existing mock authentication: running
this stack does not implement their pending real-API integration.

For port changes, host API development, direct Compose commands and troubleshooting,
see [the full Docker development guide](docs/docker-development.md).

---

## Layout

```
pos/
├── apps/                 the four things we ship
│   ├── api/              backend                       Dev 1
│   ├── mobile/           React Native                   Dev 1
│   ├── desktop/          Windows (Electron)             Dev 2
│   └── web/              browser / back-office          Dev 3
│
├── packages/             code shared BETWEEN apps
│   ├── domain/           pure money/GST, input scaling and invoice formatting
│   ├── contracts/        shared validation, schemas, types, catalogs and paths
│   ├── api-client/       typed HTTP calls with platform adapters
│   ├── payments/         portable static UPI URI and QR generation
│   └── ui/               design system + auth flow (web + desktop)
│
├── .github/
│   ├── CODEOWNERS        who reviews which folder
│   └── workflows/ci.yml  builds only what changed
│
├── package.json          workspace root + scripts
├── pnpm-workspace.yaml   tells pnpm where the packages are
├── turbo.json            task graph and caching
├── tsconfig.base.json    TypeScript settings every package extends
├── .gitattributes        lockfile conflict handling
└── .nvmrc                Node 22
```

The split is simple: **`apps/` is what we ship, `packages/` is what they share.**

---

## `apps/` — the things we ship

Each app is independent. Pick your own framework, add your own dependencies,
release on your own schedule. Nothing here forces you to deploy together.

| App | Owner | What it is | Status |
|---|---|---|---|
| `api` | Dev 1 | Backend API + Postgres | Express 5 + Drizzle + PostgreSQL; auth, business profiles, invoice preferences, items and sync foundations |
| `mobile` | Dev 1 | React Native, offline-first billing | Expo SDK 57; login, first-business setup, SQLite and billing demo |
| `desktop` | Dev 2 | Electron, offline-first billing, thermal printing | How much it shares with `web` is open |
| `web` | Dev 3 | Back-office: reports, admin | Decided: offline **reading** only, no offline billing |

Each folder has a README with the decisions already made and the ones still
open. Read yours before you start — some of them are load-bearing for the other
apps (tenant isolation, integer money, the sync log).

All four apps already have package manifests and scripts. Use the team quick-start
commands above; do not run `pnpm init` again inside an existing app.

---

## `packages/` — code shared between apps

This is the part worth understanding properly, because it's the reason the
repo is laid out this way at all.

### What it is

A package in `packages/` is an ordinary npm package that **never gets
published**. It lives in this repo, it's versioned with this repo, and apps
import it by name exactly as they would a package from npm:

```ts
import { calcInvoice } from "@pos/domain";
```

pnpm wires this up by symlinking the folder into each app's `node_modules`.
So `@pos/domain` is not a copy — it is *the same files on disk*. Edit
`packages/domain/src/gst.ts` and every app sees the change on its next build.
There is no publish step, no version bump, nothing to keep in sync.

### Why it exists

Mobile, desktop and the API all calculate bills independently — they have to,
because billing works offline and cannot wait for the network.

If that calculation is written three times, the three drift. Eventually the
counter PC prints ₹1,181.00 and the phone prints ₹1,180.99 for the same items.
That number goes into the customer's GSTR-1 filing, so it isn't a display bug —
it's their audit problem, and we'd be reading three codebases to find it.

Writing it once, in `packages/`, makes that class of bug impossible rather than
unlikely.

### Using a shared package in your app

Add it to your app's `package.json`:

```bash
pnpm --filter mobile add @pos/domain --workspace
```

which writes:

```json
{ "dependencies": { "@pos/domain": "workspace:*" } }
```

`workspace:*` means "the copy in this repo" — pnpm will never go to npm looking
for it. Then just import:

```ts
import { calcInvoice, formatINR } from "@pos/domain";

const invoice = calcInvoice(
  [{ qtyMilli: 3000, ratePaise: 33_361, gstRateBp: 1800 }],
  "intra",
);

invoice.subTotalPaise;   // 118098
invoice.roundOffPaise;   // 2
invoice.totalPaise;      // 118100
formatINR(invoice.totalPaise);   // "₹1,181.00"
```

### There is no build step

Packages here ship **TypeScript source**, not compiled output:

```json
{ "main": "./src/index.ts" }
```

Node 22 strips types natively and every bundler we use (Metro for React Native,
Vite for web and Electron) compiles TypeScript already. So there's no `dist/`,
no watch process, no stale build to debug — your app's bundler compiles the
shared source along with your own.

Add a build step only if something genuinely can't consume TypeScript. Nothing
we use has that problem today.

### What belongs in `packages/` — and what doesn't

**Put it here if two or more apps must agree on it *exactly*:**

- tax and money arithmetic — a disagreement is wrong numbers on a legal document
- the sync protocol — mobile and desktop must speak it identically
- API request/response types — so a backend change breaks the build, not a customer
- validation rules — GSTIN format, HSN codes, phone numbers

**Leave it in your app if:**

- only one app uses it
- two apps have something that merely *looks* similar — near-identical is not
  identical, and forcing them together creates a shared thing that fits neither
- it's small enough that copying five lines is cheaper than a shared dependency

The user requires shared-first implementation for reusable cross-app behavior.
Every AI must search `packages/`, add missing common rules there, and import them
into all consumers. Platform storage, security and UI adapters stay in apps.
See [the shared-code policy and source map](docs/shared-code.md).

### Adding a new package

```bash
mkdir -p packages/sync/src
```

`packages/sync/package.json`:

```json
{
  "name": "@pos/sync",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "test": "node --test src/*.test.ts",
    "typecheck": "tsc --noEmit"
  }
}
```

`packages/sync/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "declaration": false,
    "allowImportingTsExtensions": true
  },
  "include": ["src"]
}
```

Then `pnpm install` at the root to link it, and add it to the consuming apps.
Name it `@pos/<something>` — the prefix is what tells everyone at a glance that
it's ours and unpublished.

---

## `packages/domain` — what's in it today

Money and GST. Pure functions: no database, no clock, no config lookup. Same
inputs, same outputs, on every platform — which is the only way an offline bill
and its server-side copy can be guaranteed to agree.

**Two rules the whole package is built on:**

1. **Money is an integer number of paise.** Never a float. Floating point can't
   represent 0.1 exactly, and one float multiply in a tax calculation is exactly
   how the two devices end up a paisa apart.
2. **Quantities are integers scaled by 1000.** 1.5 kg is `1500`. Same reason.

**`money.ts`**

| Export | What it does |
|---|---|
| `mulDiv(a, b, d)` | `(a × b) / d` in exact integer maths, rounded half away from zero. The intermediate product runs through BigInt, so `qty × rate` can't silently lose precision past 2⁵³ |
| `applyRate(paise, bp)` | Applies a basis-point rate. 18% is `1800` |
| `roundToRupee(paise)` | Nearest rupee, half away from zero — Section 170 of the CGST Act |
| `splitHalf(paise)` | Splits tax into two halves that sum back *exactly*. On odd paise the second half takes the extra one, so CGST + SGST always equals the GST charged |
| `formatINR` / `formatQty` | Display only. Never feed the result back into a calculation |
| `BP`, `QTY_SCALE`, `RUPEE` | `10_000`, `1_000`, `100` |

**`gst.ts`**

| Export | What it does |
|---|---|
| `calcLine(line, supply)` | One invoice line → gross, discount, taxable, CGST/SGST/IGST, cess, total |
| `calcInvoice(lines, supply, opts)` | Whole invoice → per-line breakdown, totals, round-off, grand total |

`supply` is `"intra"` (splits into CGST + SGST) or `"inter"` (single IGST),
decided by comparing the seller's and buyer's state codes.

Handles fractional quantities, percentage and flat discounts, GST-inclusive
pricing, and compensation cess.

**Tests**

```bash
pnpm --filter @pos/domain test
```

Tests cover calculations, exact input parsing and invoice formatting. They cover the rounding rules, the odd-paise CGST/SGST
split, inclusive-rate back-out, the ₹1,181.00 round-off case, and that the same
bill computes identically every time.

**Keep them green.** This is the one package where a regression is a wrong number
on somebody's tax filing.

### Planned

- **`@pos/sync`** — the offline mutation queue, cursor and idempotency logic.
  Shared by mobile and desktop behind a small storage-adapter interface
  (`expo-sqlite` one side, `better-sqlite3` the other). This is the hardest code
  in the project and the single most important thing not to write twice. Waiting
  on the client outbox and push contract.
- **Implemented `@pos/contracts`** — portable Zod contracts and inferred types,
  validators, catalogs, roles, paths, and pure consistency rules. Used by API and mobile.
- **Implemented `@pos/api-client`** — typed methods using those schemas directly;
  mobile supplies its URL and secure-storage adapter. Web/desktop can supply theirs.

---

## Root config — what each file does

| File | What it's for |
|---|---|
| `pnpm-workspace.yaml` | Tells pnpm that `apps/*` and `packages/*` are workspace members, so it can link them to each other |
| `package.json` | Root scripts (`pnpm test` runs everything) and the shared dev tooling |
| `turbo.json` | Task graph — what depends on what, what's cacheable. Also how CI knows to build only the changed apps |
| `tsconfig.base.json` | Strict TypeScript settings every package extends, so all four apps agree on what's a type error |
| `.gitattributes` | Marks `pnpm-lock.yaml` as binary so conflicts there are mechanical instead of a manual merge |
| `.nvmrc` | Node 22 — needed for native TypeScript, which is why packages have no build step |

---

## Environment variables

All four apps use **one root `.env`** and **one root `.env.example`**:

```sh
pnpm docker:setup
# Edit .env at the repository root; no app-local env files are needed.
```

| Root field | Consumer |
| --- | --- |
| DATABASE_URL / DATABASE_URL_UNPOOLED / JWT_SECRET / AUTH_METHOD | Backend and migration commands only |
| WEB_API_URL | Web VITE_API_URL (default /api, through the Vite proxy) |
| DESKTOP_API_URL | Windows/Electron VITE_API_URL |
| MOBILE_API_URL | Expo EXPO_PUBLIC_API_URL; device-specific commands override it |
| CLIENT_SENTRY_DSN / DESKTOP_UPDATE_FEED_URL | Public client telemetry/update settings |
| NEON_ADMIN_DATABASE_URL | Optional one-time Neon role provisioning only |

`scripts/environment.mjs` is the common loader used by each app's dev/build
commands. It passes only public settings to client tools; server secrets remain
excluded from their process environments and bundles. Docker selects environment
keys per service and excludes .env from image builds. Never inject the entire
root file into a client or prefix a database/provider secret with VITE_/EXPO_PUBLIC_.

Setup preserves credentials and the JWT when migrating old files. After editing
root configuration, restart the relevant command/container; release clients need
a rebuild. Turbo includes the root env/build settings in its build cache inputs.
The actual .env is ignored; commit only .env.example. Use Neon `--no-env-pull`
so its owner URLs cannot replace the restricted runtime URLs.

---

## Working with Claude

Every folder has a `CLAUDE.md`. Claude Code reads the nearest one up the tree,
so whichever app you are working in, the right rules load automatically — you
don't have to paste conventions into a prompt.

| File | Applies to | Covers |
|---|---|---|
| `CLAUDE.md` | everything | integer paise, tax only from `@pos/domain`, derived values are never synced, append-only transactions, RLS |
| `apps/api/CLAUDE.md` | backend | the RLS pattern, `sync_log` on every write, why `bigserial` loses data, invoice numbering, idempotency |
| `apps/mobile/CLAUDE.md` | React Native | SQLite is the UI's source of truth, client-generated UUIDv7, per-device invoice series |
| `apps/desktop/CLAUDE.md` | Electron | the `platform` module boundary, don't build a second sync engine |
| `apps/web/CLAUDE.md` | browser | back-office scope, and why offline billing is not allowed here |
| `packages/domain/CLAUDE.md` | shared money code | pure functions, no deps, rounding is a contract |

Each one also says **what to decide yourself and what to bring to the team** —
routine shared extraction/reuse is required under the standing shared-first
policy; breaking API/financial/security decisions outside the task still need
discussion, and shared changes still receive team review.

Keep them current. If you make a decision that changes how the code should be
written, put it in the relevant `CLAUDE.md` in the same PR — that is what stops
three people's Claude sessions drifting apart.

---

## Workspace commands and checks

Use the Docker quick start at the top for a complete local development stack.
The lower-level workspace commands below run host tools only; they do not start
PostgreSQL, apply migrations or wait for the API.

### Running just your app

To start only a host app when its dependencies are already running:

```bash
cd apps/mobile
pnpm dev
```

Or stay at the root and filter:

```bash
pnpm --filter mobile run dev             # only the RN app
pnpm --filter mobile add zustand         # add a dep to mobile only
pnpm turbo run dev --filter=api --filter=mobile   # both, nothing else
```

`--filter` matches the `name` in each `package.json`, not the folder.

| Filter | Means |
|---|---|
| `--filter mobile` | just that app |
| `--filter mobile...` | mobile **and** what it depends on (pulls in `@pos/domain`) |
| `--filter ...@pos/domain` | domain **and** every app that depends on it |
| `--filter "./apps/*"` | all apps, no packages |

Before changing shared money logic, the third one tells you what it affects:

```bash
pnpm turbo run test --filter=...@pos/domain
```

### Everything else

```bash
pnpm install                           # once, at the root
pnpm test                              # all tests
pnpm check:shared                      # shared-code guard
pnpm turbo run typecheck test          # what CI runs
```

Use `pnpm format <file-or-glob>` to format code and
`pnpm format:check <file-or-glob>` to verify formatting. Both use the root
Prettier configuration. Use `.` as the target for a repository-wide run.

CI filters too — `--filter=...[origin/main]` builds only what the PR touched,
so a web change never triggers a mobile build.

---

## Working together

- **Branch off `main`, PR, squash merge.** No gitflow — there are three of us.
- **Merge within 2–3 days.** Long-lived branches cause conflicts in any layout;
  that's not a monorepo problem, it's a branch-age problem.
- **You won't conflict with each other.** Git conflicts happen on the same
  *file*, not the same repo. Dev 2 never opens `apps/api`; Dev 3 never opens
  `apps/mobile`. The only shared surface is `packages/` — and if two of us edit
  the tax logic in the same week, we *want* to notice that.
- **`.github/CODEOWNERS`** routes each review to the right person automatically.
  Replace the placeholder usernames with real handles and turn on branch
  protection, or it's just a text file.
- **CI only builds what changed.** A web change does not trigger a mobile build.
- **`pnpm-lock.yaml` conflict?** Take either side, re-run `pnpm install`, commit.
  Thirty seconds, no thinking.

## Still open

| Decision | Who | Notes |
|---|---|---|
| Production authentication | Dev 1 + team | Development uses phone/password; production may choose password or OTP |
| Bluetooth printing verification | Dev 1 | Expo development builds selected; test a physical thermal printer early |
| Do `desktop` and `web` share UI? | Dev 2 + Dev 3 | Decide before either of you builds the same screen twice |
| Where superadmin lives | Dev 3 | A route inside `web`, or its own app |

## Current authentication

Development uses phone + password. Account signup, login, first-business setup,
refresh rotation/reuse handling, and isolated database integration tests are
implemented. OTP is a separately selected alternative; production verification
and recovery remain decisions for later. See [the auth contract](docs/auth-development.md).

## Invoice Settings backend

Invoice preference GET/PATCH, shared catalogs, typed client methods, versioned
storage and transactional sync are implemented. See the
[integration guide](docs/invoice-settings.md),
[complete example response](docs/examples/invoice-settings-response.json).
The integration guide also retains useful reference field mappings.
Bank account metadata, immutable opening entries, recoverable archive/restore,
local UPI QR generation and Invoice Settings selectors are also implemented; see
[the bank integration guide](docs/bank-accounts.md). Rendering, full bank ledger,
real media, AI/custom themes and printing remain dependent modules.
Apply migrations through 0007 and all manual migrations with `pnpm --filter api db:prepare` or the normal
Docker startup before using these endpoints on an existing database.

### Manage Users backend

See [the API/integration guide](docs/manage-users.md) for the fourteen implemented
operations and shared client. Role assignment is available; detailed permissions
are deferred. User management currently requires the business owner. Invitations
use manual token handoff and the invitee's own authenticated account. Apply all
generated/manual migrations through the normal setup flow before starting the API.

## Team documentation

Swagger at `http://localhost:3000/docs` documents the current API.
Use these guides for setup and frontend integration; remaining work stays in one backlog.

| Need | Guide |
| --- | --- |
| Run backend/web/mobile/desktop independently | [Docker workflow](docs/docker-development.md) |
| Configure the shared database | [Neon setup](docs/neon-development.md) |
| Login, tokens and business selection | [Authentication](docs/auth-development.md) |
| Business Settings integration | [Business Profile](docs/business-profile.md) |
| Invoice Settings integration and field mappings | [Invoice Settings](docs/invoice-settings.md) |
| Bank accounts and payment QR | [Bank APIs](docs/bank-accounts.md) |
| Party profiles, categories, custom fields and bank metadata | [Parties API](docs/parties.md) |
| Shared web/desktop UI and platform adapters | [Shared UI guide](docs/desktop-shared-ui.md) |
| Manage Users integration with existing screens | [Manage Users](docs/manage-users.md#frontend-integration-with-the-existing-ui) |
| What remains in every module | [Single project backlog](docs/settings-backlog.md) |
| Rules every coding agent/team member must follow | [Shared-code policy](docs/shared-code.md) |
