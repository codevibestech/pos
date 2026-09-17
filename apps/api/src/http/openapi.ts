import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { ROLES } from "../db/schema/auth.ts";
import {
  createBusinessSchema,
  refreshSchema,
  requestOtpSchema,
  switchBusinessSchema,
  verifyOtpSchema,
} from "../modules/auth/auth.schema.ts";
import { createItemSchema, updateItemSchema } from "../modules/items/items.schema.ts";

/**
 * The spec is GENERATED from the same zod schemas the routes validate with.
 *
 * A hand-written openapi.yaml is a second source of truth, and it starts lying
 * the first time someone adds a field. Here, changing a schema changes the docs,
 * because they are the same object.
 */
extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

const bearer = registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
});

const secured = [{ [bearer.name]: [] }];

/* ---------------------------------------------------------------- */
/* Response shapes                                                   */
/* ---------------------------------------------------------------- */

const errorResponse = registry.register(
  "Error",
  z.object({
    error: z.object({
      code: z.string().openapi({ example: "unauthorized" }),
      message: z.string().optional(),
      issues: z.array(z.unknown()).optional(),
    }),
  }),
);

const businessSummary = registry.register(
  "BusinessSummary",
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    role: z.enum(ROLES),
  }),
);

const session = registry.register(
  "Session",
  z.object({
    accessToken: z.string().openapi({ description: "JWT, valid 1 hour" }),
    refreshToken: z.string().openapi({ description: "Opaque, 90 days, rotates on every use" }),
    expiresIn: z.number().int(),
    businessId: z.string().uuid().nullable().openapi({
      description: "null for a brand-new user with no business yet",
    }),
    businesses: z.array(businessSummary),
  }),
);

const json = <T extends z.ZodTypeAny>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodTypeAny>(schema: T) => ({ content: json(schema) });

const failures = {
  400: { description: "Validation failed", content: json(errorResponse) },
  401: { description: "Not authenticated", content: json(errorResponse) },
};

/* ---------------------------------------------------------------- */
/* Auth                                                              */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "post",
  path: "/auth/otp/request",
  tags: ["auth"],
  summary: "Send a login code",
  description:
    "Always returns 202, whether or not the number is registered — otherwise this " +
    "endpoint could be used to find out which numbers have accounts.\n\n" +
    "**In development the code is printed to the API server log.** There is no SMS " +
    "provider wired up, so that log line is how you sign in.",
  request: { body: body(requestOtpSchema) },
  responses: {
    202: { description: "Code sent (or silently not, if the number is unknown)" },
    429: { description: "Too many codes requested", content: json(errorResponse) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: "/auth/otp/verify",
  tags: ["auth"],
  summary: "Verify the code and start a session",
  description:
    "Creates the user on first use — there is no separate signup. Registers the " +
    "device and allocates its counter code, which is what lets it number invoices " +
    "offline.\n\nA user with no business yet gets `businessId: null` and empty " +
    "tokens; call `POST /account/businesses` next.",
  request: { body: body(verifyOtpSchema) },
  responses: {
    200: { description: "Signed in", content: json(session) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: "/auth/refresh",
  tags: ["auth"],
  summary: "Rotate tokens",
  description:
    "Returns a new pair and invalidates the one presented. Presenting an " +
    "already-rotated token means it was captured and replayed, so every token in " +
    "that family is revoked and the device must sign in again.",
  request: { body: body(refreshSchema) },
  responses: { 200: { description: "Rotated", content: json(session) }, ...failures },
});

registry.registerPath({
  method: "post",
  path: "/auth/switch-business",
  tags: ["auth"],
  summary: "Move this session to another business",
  request: { body: body(switchBusinessSchema) },
  responses: { 200: { description: "Switched", content: json(session) }, ...failures },
});

registry.registerPath({
  method: "post",
  path: "/auth/logout",
  tags: ["auth"],
  summary: "Revoke this device's session",
  request: { body: body(refreshSchema) },
  responses: { 204: { description: "Revoked" }, ...failures },
});

/* ---------------------------------------------------------------- */
/* Account                                                           */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "post",
  path: "/account/businesses",
  tags: ["account"],
  summary: "Create a business",
  description:
    "The bootstrap: a new user has a token but no tenant. The caller becomes its " +
    "owner. Send a client-generated UUIDv7 as `id`.",
  security: secured,
  request: { body: body(createBusinessSchema) },
  responses: {
    201: { description: "Created", content: json(z.object({ business: businessSummary })) },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: "/account/me",
  tags: ["account"],
  summary: "Who this token says you are",
  security: secured,
  responses: {
    200: {
      description: "Current context",
      content: json(
        z.object({
          userId: z.string().uuid(),
          businessId: z.string().uuid(),
          role: z.enum(ROLES),
          deviceId: z.string().uuid().nullable(),
        }),
      ),
    },
    ...failures,
  },
});

/* ---------------------------------------------------------------- */
/* Items                                                             */
/* ---------------------------------------------------------------- */

const itemIdParam = z.object({
  id: z.string().uuid().openapi({ param: { name: "id", in: "path" } }),
});

registry.registerPath({
  method: "get",
  path: "/items",
  tags: ["items"],
  summary: "List items",
  description: "Scoped to the business in your token. Soft-deleted items are excluded.",
  security: secured,
  responses: {
    200: { description: "Items", content: json(z.object({ items: z.array(z.unknown()) })) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: "/items",
  tags: ["items"],
  summary: "Create an item",
  description:
    "Money is integer **paise** and rates are **basis points** — ₹99.50 is " +
    "`9950`, and 18% GST is `1800`. Devices create items offline, so `id` is " +
    "generated by the client.",
  security: secured,
  request: { body: body(createItemSchema) },
  responses: {
    201: { description: "Created", content: json(z.object({ item: z.unknown() })) },
    ...failures,
  },
});

registry.registerPath({
  method: "patch",
  path: "/items/{id}",
  tags: ["items"],
  summary: "Update an item",
  description:
    "Send the `baseVersion` you last read. If it no longer matches, the item " +
    "changed on the server and you get a 409 rather than a silent overwrite.",
  security: secured,
  request: { params: itemIdParam, body: body(updateItemSchema) },
  responses: {
    200: { description: "Updated", content: json(z.object({ item: z.unknown() })) },
    409: { description: "Changed on the server", content: json(errorResponse) },
    ...failures,
  },
});

registry.registerPath({
  method: "delete",
  path: "/items/{id}",
  tags: ["items"],
  summary: "Delete an item (soft)",
  description: "The row stays — invoices reference it, and other devices need the tombstone.",
  security: secured,
  request: { params: itemIdParam },
  responses: { 204: { description: "Deleted" }, ...failures },
});

/* ---------------------------------------------------------------- */
/* Sync                                                              */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "get",
  path: "/sync/pull",
  tags: ["sync"],
  summary: "Changes since a cursor",
  description:
    "Returns this business's changes with `seq > since`, oldest first. Store " +
    "`nextSeq` and send it back next time. Keep pulling while `hasMore` is true.",
  security: secured,
  request: {
    query: z.object({
      since: z.coerce.number().int().min(0).default(0).openapi({ example: 0 }),
      limit: z.coerce.number().int().positive().max(500).default(500),
    }),
  },
  responses: {
    200: {
      description: "Changes",
      content: json(
        z.object({
          changes: z.array(z.unknown()),
          nextSeq: z.number().int(),
          hasMore: z.boolean(),
        }),
      ),
    },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: "/health",
  tags: ["ops"],
  summary: "Liveness, including a database round-trip",
  responses: {
    200: { description: "Healthy" },
    503: { description: "Database unreachable" },
  },
});

export function buildOpenApiDocument() {
  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.3",
    info: {
      title: "POS API",
      version: "0.1.0",
      description:
        "GST billing backend.\n\n" +
        "### Signing in\n" +
        "1. `POST /auth/otp/request` with your phone in E.164 (`+919876543210`)\n" +
        "2. Read the code from the **API server log** — no SMS provider is wired up in dev\n" +
        "3. `POST /auth/otp/verify` to get tokens\n" +
        "4. If `businessId` is null, `POST /account/businesses` first\n" +
        "5. Paste the access token into **Authorize** above\n\n" +
        "### Conventions\n" +
        "- Money is an integer number of **paise**. ₹1,181.00 is `118100`.\n" +
        "- Quantities are integers scaled by 1000. 1.5 kg is `1500`.\n" +
        "- Tax rates are **basis points**. 18% is `1800`.\n" +
        "- Ids are client-generated UUIDv7, because devices create records offline.",
    },
    servers: [{ url: "/" }],
    tags: [
      { name: "auth", description: "Phone + OTP. No password, no email." },
      { name: "account", description: "The user, and the businesses they can open." },
      { name: "items", description: "Product catalogue." },
      { name: "sync", description: "Offline change feed." },
      { name: "ops", description: "Health." },
    ],
  });
}
