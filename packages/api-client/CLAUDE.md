# @pos/api-client

Read root CLAUDE.md and docs/shared-code.md. Use @pos/contracts for requests,
responses and paths; never recreate schemas/types here. This package supplies
portable fetch transport and typed methods for existing endpoints.

Inject the base URL, secure token-storage adapter and optional fetch implementation.
No native storage, React, Node-only APIs, process/env or app imports. Coordinate
refresh rotations; do not clear credentials on temporary network/server failures.
Avoid shared instances across unrelated users. Billing must remain offline and
must not await this client. Test refresh races/errors and validate against the
real API's integration suite when contracts change.
