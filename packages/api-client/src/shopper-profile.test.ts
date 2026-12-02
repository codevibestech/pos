import assert from "node:assert/strict";
import test from "node:test";
import { createApiClient } from "./index.ts";

const profile = {
  name: "Asha Rao",
  address: "12 Market Road",
  stateCode: 29,
  city: "Bengaluru",
  pincode: "560001",
};
const response = { phone: "+919876543210", profile };
const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

test("storefront profile calls use the shopper token and the store profile API", async () => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const api = createApiClient({
    baseUrl: "https://pos.example.test",
    tokens: {
      getAccessToken: async () => "merchant-token-must-not-be-used",
      getRefreshToken: async () => null,
      saveTokens: async () => {},
      clearTokens: async () => {},
    },
    fetch: async (url, init = {}) => {
      requests.push({ url: String(url), init });
      return json(response);
    },
  });

  assert.deepEqual(await api.storefront.profile("kg-store", "shopper-token"), response);
  const mutation = {
    mutationId: "019ab001-0000-7000-8000-000000000094",
    profile,
  };
  assert.deepEqual(
    await api.storefront.saveProfile("kg-store", "shopper-token", mutation),
    response,
  );

  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.url, "https://pos.example.test/storefronts/kg-store/profile");
  assert.equal(requests[0]?.init.method, undefined);
  assert.equal(new Headers(requests[0]?.init.headers).get("authorization"), "Bearer shopper-token");
  assert.equal(requests[1]?.url, requests[0]?.url);
  assert.equal(requests[1]?.init.method, "PUT");
  assert.equal(new Headers(requests[1]?.init.headers).get("authorization"), "Bearer shopper-token");
  assert.deepEqual(JSON.parse(String(requests[1]?.init.body)), mutation);
});
