import { and, eq, isNull } from "drizzle-orm";
import { bankAccounts } from "../../db/schema/bank-accounts.ts";
import type { Tx } from "../../db/client.ts";

export async function readStoreUpiPayee(tx: Tx, businessId: string, accountId: string | null) {
  if (!accountId) return null;
  const [account] = await tx
    .select({ upiId: bankAccounts.upiId, payeeName: bankAccounts.name })
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.businessId, businessId),
        eq(bankAccounts.id, accountId),
        isNull(bankAccounts.archivedAt),
      ),
    );
  return account?.upiId
    ? { bankAccountId: accountId, upiId: account.upiId, payeeName: account.payeeName }
    : null;
}
