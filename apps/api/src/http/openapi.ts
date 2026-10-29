import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import {
  healthResponseSchema, otpRequestResponseSchema, uuidSchema, errorResponseSchema,
  businessSummarySchema, sessionResponseSchema, authConfigResponseSchema,
  businessCreatedResponseSchema, accountContextResponseSchema, itemResponseSchema,
  itemsResponseSchema, pullQuerySchema, pullResponseSchema, apiRoutes, openApiPath,
  createBusinessSchema, refreshSchema, requestOtpSchema, switchBusinessSchema,
  verifyOtpSchema, loginSchema, registerSchema, createItemSchema, updateItemSchema,
  businessCatalogsResponseSchema, businessProfileResponseSchema, patchBusinessSchema,
} from "@pos/contracts";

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

const errorResponse = registry.register("Error", errorResponseSchema);
const businessSummary = registry.register("BusinessSummary", businessSummarySchema);
const session = registry.register("Session", sessionResponseSchema);

const json = <T extends z.ZodTypeAny>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodTypeAny>(schema: T) => ({ content: json(schema) });

const failures = {
  400: { description: "Validation failed", content: json(errorResponse) },
  401: { description: "Not authenticated", content: json(errorResponse) },
  403: { description: "Business required or method disabled", content: json(errorResponse) },
};

/* ---------------------------------------------------------------- */
/* Auth                                                              */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "get", path: openApiPath(apiRoutes.auth, "config"), tags: ["auth"], summary: "Enabled authentication method",
  responses: { 200: { description: "Configuration", content: json(authConfigResponseSchema) } },
});
registry.registerPath({
  method: "post", path: openApiPath(apiRoutes.auth, "register"), tags: ["auth"], summary: "Create a development password account",
  description: "Enabled only outside production, with AUTH_METHOD=password. Phone ownership is not verified. " +
    "Uses a 15–128 character password. An existing account is never overwritten.",
  request: { body: body(registerSchema) },
  responses: { 201: { description: "Account created", content: json(session) },
    409: { description: "Account already exists" },
    429: { description: "Too many requests" }, ...failures },
});
registry.registerPath({
  method: "post", path: openApiPath(apiRoutes.auth, "login"), tags: ["auth"], summary: "Sign in with phone and password",
  description: "Requires AUTH_METHOD=password. New accounts receive real account tokens with businessId=null. " +
    "Those tokens can create a business but cannot access item or sync APIs.",
  request: { body: body(loginSchema) },
  responses: { 200: { description: "Signed in", content: json(session) },
    429: { description: "Too many requests" }, ...failures },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "otpRequest"),
  tags: ["auth"],
  summary: "Send a login code",
  description:
    "Always returns 202, whether or not the number is registered — otherwise this " +
    "endpoint could be used to find out which numbers have accounts.\n\n" +
    "Requires AUTH_METHOD=otp. **In development the code is printed to the API server log.** There is no SMS " +
    "provider wired up, so that log line is how you sign in.",
  request: { body: body(requestOtpSchema) },
  responses: {
    202: { description: "Code sent (or silently not, if the number is unknown)", content: json(otpRequestResponseSchema) },
    429: { description: "Too many codes requested", content: json(errorResponse) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "otpVerify"),
  tags: ["auth"],
  summary: "Verify the code and start a session",
  description:
    "Creates the user on first use — there is no separate signup. Registers the " +
    "device and allocates its counter code, which is what lets it number invoices " +
    "offline. Requires AUTH_METHOD=otp.\n\nA user with no business gets real account tokens " +
    "with businessId=null. Create a business, then switch or refresh into it.",
  request: { body: body(verifyOtpSchema) },
  responses: {
    200: { description: "Signed in", content: json(session) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "refresh"),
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
  path: openApiPath(apiRoutes.auth, "switchBusiness"),
  tags: ["auth"],
  summary: "Move this session to another business",
  request: { body: body(switchBusinessSchema) },
  responses: { 200: { description: "Switched", content: json(session) }, ...failures },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "logout"),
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
  path: openApiPath(apiRoutes.account, "businesses"),
  tags: ["account"],
  summary: "Create a business",
  description:
    "The bootstrap: a new user has a token but no tenant. The caller becomes its " +
    "owner. Send a client-generated UUIDv7 as `id`.",
  security: secured,
  request: { body: body(createBusinessSchema) },
  responses: {
    201: { description: "Created", content: json(businessCreatedResponseSchema) },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.account, "me"),
  tags: ["account"],
  summary: "Who this token says you are",
  security: secured,
  responses: {
    200: {
      description: "Current context",
      content: json(accountContextResponseSchema),
    },
    ...failures,
  },
});

/* ---------------------------------------------------------------- */
/* Business profiles                                                 */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "get", path: openApiPath(apiRoutes.businesses, "catalogs"), tags: ["businesses"],
  summary: "Versioned business classifications", security: secured,
  description: "Available to account-only and selected-business sessions. IDs belong to this application.",
  responses: { 200: { description: "Catalogs", content: json(businessCatalogsResponseSchema) }, ...failures },
});
registry.registerPath({
  method: "get", path: openApiPath(apiRoutes.businesses, "current"), tags: ["businesses"],
  summary: "Read the selected business profile", security: secured,
  description: "Business selection comes only from the verified token. All three business roles may read. " +
    "Fetch this after selecting a business to bootstrap its current profile.",
  responses: { 200: { description: "Profile", content: json(businessProfileResponseSchema) },
    404: { description: "Business not found", content: json(errorResponse) }, ...failures },
});
registry.registerPath({
  method: "patch", path: openApiPath(apiRoutes.businesses, "current"), tags: ["businesses"],
  summary: "Update the selected business profile", security: secured,
  description: "Owner only. Send mutationId, baseVersion and a nonempty changes object. " +
    "Omission preserves a field; null clears nullable fields; arrays replace the entire field. " +
    "Retries of the same normalized request by the same actor return the stored response, " +
    "even after later edits. Changed payloads/actors using that ID conflict. Unknown fields are rejected. " +
    "gstRegistered=true requires a GSTIN; false requires gstin=null. Format checks do not verify registration. " +
    "Profile version, mutation result and one business sync event commit together. " +
    "Rights follow the existing signed access-token lifetime; refresh rechecks membership.",
  request: { body: body(patchBusinessSchema) },
  responses: { 200: { description: "Updated profile or original replay result", content: json(businessProfileResponseSchema) },
    404: { description: "Business not found", content: json(errorResponse) },
    409: { description: "Stale version or reused mutation ID", content: json(errorResponse) }, ...failures },
});

/* ---------------------------------------------------------------- */
/* Items                                                             */
/* ---------------------------------------------------------------- */

const itemIdParam = z.object({
  id: uuidSchema.openapi({ param: { name: "id", in: "path" } }),
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.items, "collection"),
  tags: ["items"],
  summary: "List items",
  description: "Scoped to the business in your token. Soft-deleted items are excluded.",
  security: secured,
  responses: {
    200: { description: "Items", content: json(itemsResponseSchema) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.items, "collection"),
  tags: ["items"],
  summary: "Create an item",
  description:
    "Money is integer **paise** and rates are **basis points** — ₹99.50 is " +
    "`9950`, and 18% GST is `1800`. Devices create items offline, so `id` is " +
    "generated by the client.",
  security: secured,
  request: { body: body(createItemSchema) },
  responses: {
    201: { description: "Created", content: json(itemResponseSchema) },
    ...failures,
  },
});

registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.items, "byId"),
  tags: ["items"],
  summary: "Update an item",
  description:
    "Send the `baseVersion` you last read. If it no longer matches, the item " +
    "changed on the server and you get a 409 rather than a silent overwrite.",
  security: secured,
  request: { params: itemIdParam, body: body(updateItemSchema) },
  responses: {
    200: { description: "Updated", content: json(itemResponseSchema) },
    409: { description: "Changed on the server", content: json(errorResponse) },
    ...failures,
  },
});

registry.registerPath({
  method: "delete",
  path: openApiPath(apiRoutes.items, "byId"),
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
  path: openApiPath(apiRoutes.sync, "pull"),
  tags: ["sync"],
  summary: "Changes since a cursor",
  description:
    "Returns this business's changes with `seq > since`, oldest first. Store " +
    "`nextSeq` and send it back next time. Keep pulling while `hasMore` is true.",
  security: secured,
  request: {
    query: pullQuerySchema,
  },
  responses: {
    200: {
      description: "Changes",
      content: json(pullResponseSchema),
    },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.ops, "health"),
  tags: ["ops"],
  summary: "Liveness, including a database round-trip",
  responses: {
    200: { description: "Healthy", content: json(healthResponseSchema) },
    503: { description: "Database unreachable", content: json(healthResponseSchema) },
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
        "1. `GET /auth/config` identifies the selected method (password by default).\n" +
        "2. In development, `POST /auth/register` with phone and password; returning users use `/auth/login`.\n" +
        "3. Paste the access token into **Authorize**.\n" +
        "4. With businessId=null, create a business using `POST /account/businesses`.\n" +
        "5. `POST /auth/switch-business` with refreshToken and businessId returns business-scoped tokens.\n" +
        "OTP routes require AUTH_METHOD=otp; production SMS delivery is not configured.\n\n" +
        "### Conventions\n" +
        "- Money is an integer number of **paise**. ₹1,181.00 is `118100`.\n" +
        "- Quantities are integers scaled by 1000. 1.5 kg is `1500`.\n" +
        "- Tax rates are **basis points**. 18% is `1800`.\n" +
        "- Ids are client-generated UUIDv7, because devices create records offline.",
    },
    servers: [{ url: "/" }],
    tags: [
      { name: "auth", description: "Phone + password in development. OTP is an explicitly selected alternative." },
      { name: "account", description: "The user, and the businesses they can open." },
      { name: "businesses", description: "Selected-business profile and classification catalogs." },
      { name: "items", description: "Product catalogue." },
      { name: "sync", description: "Offline change feed." },
      { name: "ops", description: "Health." },
    ],
  });
}
