import { conflict } from "../../http/errors.ts";
export { writeTenantResource as writePartyResource } from "../../db/resource-mutations.ts";

export function requirePartyVersion(actual: number, expected: number) {
  if (actual !== expected) throw conflict(`Resource changed on the server (version ${actual})`);
}
