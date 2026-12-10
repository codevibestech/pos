import { ConnectedSalesInvoices, type InvoiceListing } from "@pos/ui";
import { useCallback } from "react";
import { useOutletContext } from "react-router-dom";
import type { WorkspaceOutletContext } from "../../app/workspace/AppLayout.tsx";
import { useAuth } from "../auth/AuthProvider.tsx";
import { loadPurchaseInvoices } from "@pos/api-client";
import { readBusiness, sessionController } from "../auth/session.ts";
export default function SalesInvoices({ kind = "sale" }: { kind?: "sale" | "purchase" }) {
  const { context } = useAuth();
  const listingState = useOutletContext<WorkspaceOutletContext>();
  const rememberListing = useCallback((listing: InvoiceListing) => {
    listingState.purchaseInvoiceListing = listing;
  }, [listingState]);
  if (!context?.businessId) return null;
  const { userId, businessId, role } = context;
  return (
    <ConnectedSalesInvoices
      key={kind + ":" + userId + ":" + businessId}
      kind={kind}
      initialListing={kind === 'purchase' ? listingState.purchaseInvoiceListing : undefined}
      onListingChange={kind === 'purchase' ? rememberListing : undefined}
      userId={userId}
      businessId={businessId}
      load={(query) => readBusiness({ userId, businessId }, (api) => kind === "purchase" ? loadPurchaseInvoices(api, query) : api.transactions.list(query))}
      onCancel={
        role === "owner"
          ? async (id, input) => {
              await sessionController.withBusiness(userId, businessId, (api) =>
                api.transactions.cancel(id, input),
              );
            }
          : undefined
      }
    />
  );
}
