# Shared packages

Read root AGENTS.md, root CLAUDE.md, docs/shared-code.md, and the package's
CLAUDE.md. Search existing exports before adding one. Shared-first implementation
and updating all consumers are required, not optional cleanup.

Use @pos/contracts for portable validation/transport/types/catalogs,
@pos/domain for pure domain rules/calculations/formatting, and @pos/api-client
for portable HTTP calls with injected adapters. @pos/ui owns the existing shared
React presentation used by web/desktop; read its CLAUDE.md before editing it.
Never import apps, server/native
libraries or secrets into these packages. Tests may use Node's test helpers.

Run shared checks, affected package tests, consumer type checks/builds and API
integration tests as applicable. Domain tests must pass before and after changes.
Preserve team review; do not commit/push unless requested.
