import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "@pos/ui/auth";
import {
  InvoiceRevisionEditor,
  AsyncError,
  ContentSkeleton,
  CreateSalesInvoiceView,
  CreateItemPreview,
  SALES_INVOICES_PATH,
  CREATE_SALES_INVOICE_PATH,
  onlineInvoiceSelections,
  toast,
} from "@pos/ui";
import { quotationInvoicePrefill, quotationQueryKey } from "@pos/ui/quotations";
import { uuidv7 } from "uuidv7";
import { ApiError, createInventoryWorkspaceRequest, createQuotationWorkspaceClient } from "@pos/api-client";
import { useInventoryIntegration } from "@pos/ui/inventory";
import { financialInvalidationKeys } from "@pos/ui/query-policy";
import {
  uuidSchema,
  transactionResponseSchema,
  onlineInvoicePreviewSchema,
  ONLINE_ORDER_QUOTATION_PATH,
  QUOTATIONS_PATH,
  type LocalWorkspaceScope,
  type OnlineInvoicePreviewInput,
  type PreviewInvoiceResponse,
} from "@pos/contracts";
import { desktopOnlineClient } from "../platform/online";
import { desktopOnlineStore } from "../platform/onlineStore";
import { desktopFinancial, desktopInvoiceInventory } from "../platform/financial";
import { runDesktopPartyWorkspace } from "../platform/partiesAdapter";
import { desktopAuth } from "../platform/auth";
export default function CreateSalesInvoice({ onlineOrderId }: { onlineOrderId?: string }) {
  const { context, session, canWrite } = useAuth();
  if (!context?.businessId) return null;
  const scope = { userId: context.userId, businessId: context.businessId };
  const businessName =
    session?.businesses.find((row) => row.id === context.businessId)?.name ?? "My Business";
  if (onlineOrderId)
    return (
      <OnlineConversion
        key={context.userId + ":" + context.businessId + ":" + onlineOrderId}
        scope={scope}
        orderId={onlineOrderId}
        canWrite={canWrite}
        businessName={businessName}
      />
    );
  return (
    <Editor
      key={context.userId + ":" + context.businessId}
      scope={{ userId: context.userId, businessId: context.businessId }}
      canWrite={canWrite}
      businessName={
        session?.businesses.find((row) => row.id === context.businessId)?.name ?? "My Business"
      }
    />
  );
}
function Editor({
  scope,
  canWrite,
  businessName,
}: {
  scope: LocalWorkspaceScope;
  canWrite: boolean;
  businessName: string;
}) {
  const cache = useQueryClient(),
    navigate = useNavigate(),
    { invoiceId } = useParams(),
    [params] = useSearchParams(),
    duplicate = params.get("mode") === "duplicate";
  const financial = useMemo(() => desktopFinancial(scope), [scope.userId, scope.businessId]),
    inventory = useMemo(
      () => desktopInvoiceInventory(cache, scope),
      [cache, scope.userId, scope.businessId],
    );
  const [generation, setGeneration] = useState(0);
  const partyId = params.get("partyId");
  const source = useQuery({
    queryKey: ["financial-document", scope.userId, scope.businessId, invoiceId],
    enabled: !!invoiceId && uuidSchema.safeParse(invoiceId).success,
    queryFn: () => financial.document(invoiceId!),
  });
  const initialParty = useQuery({
    queryKey: ["invoice-party-profile", scope.userId + ":" + scope.businessId, partyId],
    enabled: !invoiceId && !!partyId && uuidSchema.safeParse(partyId).success,
    queryFn: () => runDesktopPartyWorkspace(scope, async (api) => (await api.get(partyId!)).party),
  });
  // Converting a saved quotation (DWP-039), from the local workspace so it works offline.
  const quotationParam = invoiceId ? null : params.get("quotationId");
  const quotations = useMemo(
    () => createQuotationWorkspaceClient((operation, args) => desktopAuth.quotationRequest({ scope, operation, args })),
    [scope.userId, scope.businessId],
  );
  const quotationKey = quotationQueryKey(scope.userId + ":" + scope.businessId);
  const quotation = useQuery({
    queryKey: [...quotationKey, "detail", quotationParam],
    enabled: !!quotationParam && uuidSchema.safeParse(quotationParam).success,
    retry: false,
    queryFn: () => quotations.get(quotationParam!),
  });
  const quoteItems = useQuery({
    queryKey: ["quotation-conversion-items", scope.userId, scope.businessId],
    enabled: !!quotationParam,
    queryFn: async () =>
      (await createInventoryWorkspaceRequest((operation, args) => desktopAuth.inventoryRequest(scope, operation, args))("listItems")).items,
  });
  const invalidate = async () => {
    await Promise.all(
      [
        ...financialInvalidationKeys(scope.userId, scope.businessId),
        ["financial-document", scope.userId, scope.businessId],
        ["sales-invoice", scope.userId, scope.businessId],
      ].map((queryKey) => cache.invalidateQueries({ queryKey })),
    );
  };
  if (
    (invoiceId && !uuidSchema.safeParse(invoiceId).success) ||
    (partyId && !uuidSchema.safeParse(partyId).success) ||
    (quotationParam && !uuidSchema.safeParse(quotationParam).success)
  )
    return <AsyncError title="Invalid invoice, party or quotation." />;
  if (quotation.isError || quoteItems.isError)
    return (
      <AsyncError
        title="Could not load the quotation and items."
        onRetry={() => {
          void quotation.refetch();
          void quoteItems.refetch();
        }}
      />
    );
  if (quotationParam && (!quotation.data || !quoteItems.data))
    return <ContentSkeleton label="Loading quotation for invoicing" />;
  const quote = quotation.data;
  if (quote && quote.status !== "open")
    return <AsyncError title="This quotation is already invoiced or deleted." />;
  let quotationSource;
  try {
    if (quote && quoteItems.data) quotationSource = quotationInvoicePrefill(quote, quoteItems.data);
  } catch (failure) {
    return <AsyncError title={failure instanceof Error ? failure.message : "Quoted items could not be loaded."} />;
  }
  if (source.isError || initialParty.isError)
    return (
      <AsyncError
        title="Could not load the local draft source."
        onRetry={() => {
          void source.refetch();
          void initialParty.refetch();
        }}
      />
    );
  if ((invoiceId && !source.data) || (partyId && !invoiceId && !initialParty.data))
    return <ContentSkeleton label="Loading local draft" />;
  if (source.data && source.data.invoice.transaction.kind !== "sale")
    return <AsyncError title="Choose a sales invoice." />;
  if (invoiceId && !duplicate && source.data?.invoice.cancellation)
    return <AsyncError title="Cancelled invoices cannot be revised. Duplicate it instead." />;
  if (invoiceId && !duplicate && source.data)
    return (
      <InvoiceRevisionEditor
        {...inventory}
        source={source.data}
        canWrite={canWrite}
        preview={(input) =>
          financial.previewRevision({
            operation: "invoice.revise",
            transactionId: invoiceId,
            input,
          })
        }
        save={async (input) => {
          await financial.issue({ operation: "invoice.revise", transactionId: invoiceId, input });
          await invalidate();
          void navigate(SALES_INVOICES_PATH + "/view/" + invoiceId);
        }}
      />
    );
  return (
    <CreateSalesInvoiceView
      key={(invoiceId ?? quotationParam ?? "new") + ":" + duplicate + ":" + generation}
      quotationSource={quotationSource}
      {...(quote ? { backHref: QUOTATIONS_PATH + "/manual/" + quote.id } : {})}
      businessName={businessName}
      partyScope={scope.userId + ":" + scope.businessId}
      posted={source.data?.invoice.transaction}
      invoiceId={invoiceId}
      duplicate={duplicate}
      initialParty={initialParty.data}
      pagedItems
      showPurchasePrice={canWrite}
      {...inventory}
      renderCreateItem={
        canWrite
          ? (onClose) => (
              <CreateInvoiceItem scope={scope} businessName={businessName} onClose={onClose} />
            )
          : undefined
      }
      loadParties={(search) =>
        runDesktopPartyWorkspace(
          scope,
          async (api) => (await api.list({ search: search || undefined, perPage: 25 })).parties,
        )
      }
      loadParty={(id) => runDesktopPartyWorkspace(scope, async (api) => (await api.get(id)).party)}
      loadBankAccounts={async () => (await financial.banks()).bankAccounts}
      liveActions={{
        canWrite,
        numbering: "automatic",
        numberPrefix: () => undefined,
        registerDevice: async () => {},
        post: async () => {
          throw new Error("Use local issuance.");
        },
        preview: (input) => financial.preview(input),
        issue: async (input) => {
          const result = transactionResponseSchema.parse(
            await financial.issue({ operation: "invoice.issue", input }),
          );
          if (quote) {
            // Queued after the invoice (dependsOn); a refused link leaves the invoice valid.
            try {
              await quotations.convert(quote.id, { mutationId: uuidv7(), baseVersion: quote.version, invoiceId: result.transaction.id });
            } catch (failure) {
              toast.error("Invoice saved, but quotation #" + quote.number + " was not marked converted: " +
                (failure instanceof Error ? failure.message : "try again from the quotation."));
            }
            void cache.invalidateQueries({ queryKey: quotationKey });
          }
          await invalidate();
          return result.transaction.id;
        },
        onSaved: (id, next) => {
          if (next) {
            if (invoiceId) void navigate(CREATE_SALES_INVOICE_PATH, { replace: true });
            else setGeneration((value) => value + 1);
          } else void navigate(SALES_INVOICES_PATH + "/view/" + id, { replace: true });
        },
      }}
    />
  );
}
/**
 * Online order → sales invoice (DWP-033). Uses Web's server review-token flow: the
 * server prices the reviewed draft, desktop holds this PC's next series number for the
 * order and posts online; an unconfirmed post is recovered from Online Orders.
 */
function OnlineConversion({
  scope,
  orderId,
  canWrite,
  businessName,
}: {
  scope: LocalWorkspaceScope;
  orderId: string;
  canWrite: boolean;
  businessName: string;
}) {
  const cache = useQueryClient(),
    navigate = useNavigate();
  const review = useRef<{
    request: OnlineInvoicePreviewInput;
    resolved: PreviewInvoiceResponse["input"];
    token: string | null;
  } | null>(null);
  const financial = useMemo(() => desktopFinancial(scope), [scope.userId, scope.businessId]),
    inventory = useMemo(
      () => desktopInvoiceInventory(cache, scope),
      [cache, scope.userId, scope.businessId],
    ),
    store = useMemo(() => desktopOnlineStore(scope, () => {}), [scope.userId, scope.businessId]),
    orders = useMemo(
      () => desktopOnlineClient(scope, "onlineOrders"),
      [scope.userId, scope.businessId],
    );
  const source = useQuery({
    queryKey: ["online-order-conversion", scope.userId, scope.businessId, orderId],
    enabled: uuidSchema.safeParse(orderId).success,
    retry: false,
    queryFn: () => store.detail(orderId),
  });
  const catalog = useQuery({
    queryKey: ["online-order-conversion-items", scope.userId, scope.businessId],
    queryFn: async () =>
      (
        await createInventoryWorkspaceRequest((operation, args) =>
          desktopAuth.inventoryRequest(scope, operation, args),
        )("listItems")
      ).items,
  });
  const back = ONLINE_ORDER_QUOTATION_PATH + "/" + orderId;
  if (!uuidSchema.safeParse(orderId).success) return <AsyncError title="Invalid online order." />;
  if (source.isError || catalog.isError)
    return (
      <AsyncError
        title="Could not load the online order and inventory. Converting needs a connection."
        onRetry={() => {
          void source.refetch();
          void catalog.refetch();
        }}
      />
    );
  if (!source.data || !catalog.data)
    return <ContentSkeleton label="Loading online invoice draft" />;
  if (source.data.cachedAt)
    return (
      <AsyncError
        title="Converting an online order needs a connection. Reconnect and retry."
        onRetry={() => void source.refetch()}
      />
    );
  const order = source.data.order;
  if (order.status !== "open")
    return <AsyncError title="This order is already invoiced or cancelled." />;
  let onlineSource;
  try {
    onlineSource = {
      quotationNumber: order.quotationNumber,
      lines: onlineInvoiceSelections(order.quote, catalog.data),
    };
  } catch (failure) {
    return (
      <AsyncError
        title={failure instanceof Error ? failure.message : "Original items could not be loaded."}
      />
    );
  }
  return (
    <CreateSalesInvoiceView
      key={orderId}
      businessName={businessName}
      partyScope={scope.userId + ":" + scope.businessId}
      onlineSource={onlineSource}
      backHref={back}
      pagedItems
      showPurchasePrice={canWrite}
      {...inventory}
      loadParties={(search) =>
        runDesktopPartyWorkspace(
          scope,
          async (api) => (await api.list({ search: search || undefined, perPage: 25 })).parties,
        )
      }
      loadParty={(id) => runDesktopPartyWorkspace(scope, async (api) => (await api.get(id)).party)}
      loadBankAccounts={async () => (await financial.banks()).bankAccounts}
      liveActions={{
        canWrite,
        numbering: "automatic",
        numberPrefix: () => undefined,
        registerDevice: async () => {},
        onlineQuote: order.quote,
        preview: async (input) => {
          const { shippingAddressId: _shipping, ...invoice } = input;
          const request = onlineInvoicePreviewSchema.parse({ baseVersion: order.version, invoice });
          const result = await orders.invoicePreview(orderId, request);
          review.current = { request, resolved: result.preview.input, token: result.reviewToken };
          return result.preview;
        },
        post: async () => {
          throw new Error("Use the reviewed online conversion.");
        },
        issue: async (input) => {
          const { mutationId, ...resolved } = input;
          const verified = review.current;
          if (!verified?.token || JSON.stringify(resolved) !== JSON.stringify(verified.resolved))
            throw new ApiError(
              409,
              "invoice_review_required",
              "Preview and review the updated invoice again.",
            );
          const result = await store.convert(orderId, {
            ...verified.request,
            mutationId,
            reviewToken: verified.token,
          });
          await Promise.all(
            [
              ...financialInvalidationKeys(scope.userId, scope.businessId),
              ["online-store-pending", scope.userId, scope.businessId],
              ["online-order-conversion", scope.userId, scope.businessId],
            ].map((queryKey) => cache.invalidateQueries({ queryKey })),
          );
          return result.invoice.transaction.id;
        },
        // The invoice reaches this PC with the next download; the quotation shows it now.
        onSaved: () => void navigate(back, { replace: true }),
      }}
    />
  );
}
function CreateInvoiceItem({
  scope,
  businessName,
  onClose,
}: {
  scope: LocalWorkspaceScope;
  businessName: string;
  onClose: () => void;
}) {
  const { inventory } = useInventoryIntegration(
    {
      ...scope,
      canWrite: true,
      pagedCatalogue: true,
      invoiceSettingsHref: "/app/settings/invoice",
    },
    desktopAuth.inventoryRequest,
  );
  const [category, setCategory] = useState("");
  return (
    <CreateItemPreview
      inventory={inventory}
      businessName={businessName}
      categories={inventory.categories?.data?.map((row) => row.name) ?? []}
      category={category}
      onCategoryChange={setCategory}
      onClose={onClose}
      onSave={onClose}
    />
  );
}
