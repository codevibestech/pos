import { createHmac, timingSafeEqual } from "node:crypto";
import { uuidSchema } from "@pos/contracts";
import { env } from "../../env.ts";
import { notFound } from "../../http/errors.ts";

/** Domain-separated capability. Rotation/version changes invalidate old links.
 * No raw bearer secret is stored in DB, sync, audit or replay records. */
export function invitationToken(businessId: string, id: string, version: number): string {
  const payload = `${businessId}.${id}.${version}`;
  const mac = createHmac("sha256", env.JWT_SECRET).update(`pos:user-invitation:v1:${payload}`).digest("hex");
  return `${payload}.${mac}`;
}
/** This signed capability, never a caller-supplied tenant ID, scopes acceptance. */
export function verifyInvitationToken(token: string, id: string): { businessId: string; version: number } {
  const [businessId, invitationId, versionString, mac, extra] = token.split(".");
  if (extra !== undefined || !uuidSchema.safeParse(businessId).success || invitationId !== id ||
    !/^[1-9]\d{0,9}$/.test(versionString ?? "") || !/^[a-f0-9]{64}$/.test(mac ?? "")) throw notFound("Invitation not found");
  const version = Number(versionString);
  if (version > 2_147_483_647) throw notFound("Invitation not found");
  const expected = invitationToken(businessId!, id, version).split(".").at(-1)!;
  if (!timingSafeEqual(Buffer.from(mac!, "hex"), Buffer.from(expected, "hex"))) throw notFound("Invitation not found");
  return { businessId: businessId!, version };
}
