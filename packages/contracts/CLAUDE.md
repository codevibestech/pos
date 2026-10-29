# @pos/contracts

Read root CLAUDE.md and docs/shared-code.md. This is the canonical location for
portable schemas, inferred API types, catalogs, route definitions and validation
rules used by backend and clients. Check existing exports before adding anything.

Runtime dependency is the existing Zod library. No database/Express/React Native,
Node-only APIs, environment reads, secrets, network calls or clocks. Never import
an app. Infer DTO types from schemas. Preserve existing wire representations and
document intentional changes; do not quietly replace legacy input policy.

Clients may validate for feedback; the API must validate/enforce independently.
Pure cross-field checks accept all required state as arguments. Database merging,
permissions and persistence stay in the backend. Export through src/index.ts and
update consumers, tests and OpenAPI together. Run pnpm check:shared and repository
checks; all three developers review shared changes through the normal process.
