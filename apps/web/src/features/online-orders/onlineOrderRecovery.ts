import type { createApiClient } from "@pos/api-client";
import { onlineOrderWriteAttemptSchema, type OnlineOrderWriteAttempt } from "@pos/contracts";
import { sessionController } from "../auth/session.ts";
import { definitiveInvoiceRejection } from "../sales/invoiceRecovery.ts";

const key = (userId: string, businessId: string) =>
  `pos.web.online-order-attempt.v1:${userId}:${businessId}`;
export function readOnlineOrderAttempt(userId: string, businessId: string) {
  const raw = localStorage.getItem(key(userId, businessId));
  return raw ? onlineOrderWriteAttemptSchema.parse(JSON.parse(raw)) : null;
}
type OnlineClient = ReturnType<typeof createApiClient>;
type AttemptResults = {
  settings: Awaited<ReturnType<OnlineClient["onlineStore"]["patch"]>>;
  cancel: Awaited<ReturnType<OnlineClient["onlineOrders"]["cancel"]>>;
  invoice: Awaited<ReturnType<OnlineClient["onlineOrders"]["invoice"]>>;
};
export async function executeOnlineOrderAttempt<K extends OnlineOrderWriteAttempt["kind"]>(
  userId: string,
  businessId: string,
  value: Extract<OnlineOrderWriteAttempt, { kind: K }>,
): Promise<AttemptResults[K]> {
  if (!navigator.locks)
    throw new Error("Safe online-order writes require Web Locks on HTTPS or localhost.");
  return navigator.locks.request(key(userId, businessId), async () => {
    const input = onlineOrderWriteAttemptSchema.parse(value),
      prior = readOnlineOrderAttempt(userId, businessId);
    if (prior && JSON.stringify(prior) !== JSON.stringify(input))
      throw new Error(
        "An earlier online-store action is unconfirmed. Reload Online Orders and recover it before changing the request.",
      );
    localStorage.setItem(key(userId, businessId), JSON.stringify(input));
    try {
      const result = await sessionController.withBusiness(userId, businessId, async (api) => {
        if (input.kind === "settings") return api.onlineStore.patch(input.input);
        if (input.kind === "cancel") return api.onlineOrders.cancel(input.id, input.input);
        return api.onlineOrders.invoice(input.id, input.input);
      });
      localStorage.removeItem(key(userId, businessId));
      return result as AttemptResults[K];
    } catch (error) {
      if (!prior && definitiveInvoiceRejection(error))
        localStorage.removeItem(key(userId, businessId));
      if (prior || !definitiveInvoiceRejection(error))
        throw new Error(
          (error instanceof Error ? error.message : "The request did not finish.") +
            " Result unconfirmed. Retry unchanged or reload Online Orders to recover the original request.",
        );
      throw error;
    }
  });
}
