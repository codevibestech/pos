import { useMemo, useState } from "react";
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
} from "@pos/ui";
import { useInventoryIntegration } from "@pos/ui/inventory";
import { financialInvalidationKeys } from "@pos/ui/query-policy";
import { uuidSchema, transactionResponseSchema, type LocalWorkspaceScope } from "@pos/contracts";
import { desktopFinancial, desktopInvoiceInventory } from "../platform/financial";
import { runDesktopPartyWorkspace } from "../platform/partiesAdapter";
import { desktopAuth } from "../platform/auth";
export default function CreateSalesInvoice() {
  const { context, session, canWrite } = useAuth();
  if (!context?.businessId) return null;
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
    (partyId && !uuidSchema.safeParse(partyId).success)
  )
    return <AsyncError title="Invalid invoice or party." />;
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
      key={(invoiceId ?? "new") + ":" + duplicate + ":" + generation}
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
