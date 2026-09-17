# pos

GST billing and POS product. One product, four faces, one repo.

See [why-monorepo.pdf](./why-monorepo.pdf) for the reasoning behind this layout.

```
apps/
  api/        backend                 Dev 1    stack TBD
  mobile/     React Native            Dev 1    Expo vs CLI TBD
  desktop/    Windows (Electron)      Dev 2
  web/        browser / back-office   Dev 3
packages/
  domain/     money + GST. Shared by all four. Already built.
```

Each app has its own README with what's decided and what's still open.
Set up your own app however you like — pick your framework, add your deps.

## Getting started

```bash
pnpm install
pnpm test
```

Node 22.18+ (see `.nvmrc`). TypeScript runs natively, so `packages/domain` has
no build step — apps import the source directly.

## The one rule

**Never calculate money or tax outside `packages/domain`.**

```ts
import { calcInvoice, formatINR } from "@pos/domain";

const inv = calcInvoice(
  [{ qtyMilli: 3000, ratePaise: 33_361, gstRateBp: 1800 }],
  "intra",
);
formatINR(inv.totalPaise);   // "₹1,181.00"
```

Money is integer paise. Quantities are integers scaled by 1000. If the mobile
app and the desktop app ever compute a total separately, they will eventually
disagree by a paise, and that number goes into a customer's GSTR-1 filing.

`pnpm --filter @pos/domain test` — 15 tests, runs in under a second. Keep it green.

## Working together

- Branch off `main`, PR, squash merge. No gitflow — there are three of you.
- Merge within 2–3 days. Long branches cause conflicts in any repo layout.
- `.github/CODEOWNERS` routes reviews by folder. Replace the placeholder
  usernames with real ones.
- CI only builds what changed — a web change does not trigger a mobile build.
- `pnpm-lock.yaml` conflict? Take either side, re-run `pnpm install`, commit.
  Thirty seconds, no thinking. (`.gitattributes` already marks it.)

## Still to build

`packages/sync` — the offline mutation queue, cursor and idempotency logic,
shared by mobile and desktop behind a small storage-adapter interface
(`expo-sqlite` on one side, `better-sqlite3` on the other).

It is the hardest code in this project and the one thing that must not exist
twice. Waiting on the backend stack decision.
