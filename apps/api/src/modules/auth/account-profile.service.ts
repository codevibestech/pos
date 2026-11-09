import {
  accountProfileResponseSchema,
  patchAccountProfileSchema,
  type PatchAccountProfileInput,
} from "@pos/contracts";
import { and, eq } from "drizzle-orm";
import { mutationRequestHash } from "../../db/mutations.ts";
import { accountProfileMutations, users } from "../../db/schema/auth.ts";
import { withSystem } from "../../db/system.ts";
import { conflict, unauthorized } from "../../http/errors.ts";

const profileColumns = {
  userId: users.id,
  name: users.name,
  phone: users.phone,
  email: users.email,
  version: users.profileVersion,
  updatedAt: users.profileUpdatedAt,
};
type ProfileRow = {
  userId: string;
  name: string | null;
  phone: string;
  email: string | null;
  version: number;
  updatedAt: Date;
};
function response(row: ProfileRow) {
  return accountProfileResponseSchema.parse({
    profile: { ...row, updatedAt: row.updatedAt.toISOString() },
  });
}

/** Self-only auth data, available before any business exists. */
export function getAccountProfile(userId: string) {
  return withSystem(async (tx) => {
    const [row] = await tx.select(profileColumns).from(users).where(eq(users.id, userId));
    if (!row) throw unauthorized("Account is unavailable");
    return response(row);
  });
}

export function patchAccountProfile(userId: string, input: PatchAccountProfileInput) {
  const request = patchAccountProfileSchema.parse(input);
  const requestHash = mutationRequestHash({ operation: "account.profile.patch.v1", request });
  return withSystem(async (tx) => {
    const [current] = await tx
      .select(profileColumns)
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!current) throw unauthorized("Account is unavailable");
    const [prior] = await tx
      .select({
        requestHash: accountProfileMutations.requestHash,
        response: accountProfileMutations.response,
      })
      .from(accountProfileMutations)
      .where(
        and(
          eq(accountProfileMutations.userId, userId),
          eq(accountProfileMutations.mutationId, request.mutationId),
        ),
      );
    if (prior) {
      if (prior.requestHash !== requestHash)
        throw conflict("Mutation ID already used for another profile request");
      return accountProfileResponseSchema.parse(prior.response);
    }
    if (current.version !== request.baseVersion)
      throw conflict("Account profile has changed. Reload before saving.");
    const [updated] = await tx
      .update(users)
      .set({
        ...request.changes,
        profileVersion: current.version + 1,
        profileUpdatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning(profileColumns);
    const result = response(updated!);
    await tx.insert(accountProfileMutations).values({
      userId,
      mutationId: request.mutationId,
      requestHash,
      response: result,
    });
    // Private account data is retrieved through /account/profile, outside business sync feeds.
    return result;
  });
}
