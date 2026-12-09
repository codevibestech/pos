import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "@pos/ui/auth";
import {
  FinancialDocumentHistory,
  InvoiceLifecycleDialog,
  AsyncError,
  Button,
  SalesInvoiceDetailView,
  useUIAction,
  SALES_INVOICES_PATH,
  CREATE_SALES_INVOICE_PATH,
  CREATE_CREDIT_NOTE_PATH,
} from "@pos/ui";
import { financialInvalidationKeys } from "@pos/ui/query-policy";
import { uuidSchema } from "@pos/contracts";
import { desktopFinancial } from "../platform/financial";
import { desktopAuth } from "../platform/auth";
import { PARTIES_PATH } from "../config";

export default function SalesInvoiceDetail({ auditInvoiceId }: { auditInvoiceId?: string } = {}) {
  const { invoiceId: routeId } = useParams(),
    invoiceId = auditInvoiceId ?? routeId ?? "",
    { context, session, canWrite } = useAuth(),
    cache = useQueryClient();
  const scope = context?.businessId
      ? { userId: context.userId, businessId: context.businessId }
      : null,
    financial = scope ? desktopFinancial(scope) : null;
  const data = useQuery({
    queryKey: ["financial-document", scope?.userId, scope?.businessId, invoiceId],
    enabled: !!scope && uuidSchema.safeParse(invoiceId).success,
    retry: false,
    queryFn: () => financial!.document(invoiceId),
  });
  const [cancel, setCancel] = useState<string>(),
    [selectedIssue, setIssue] = useState<string>(),
    [historyPage, setHistoryPage] = useState(1),
    output = useUIAction();
  const invoice = data.data?.invoice,
    doc = invoice?.transaction;
  const invalidate = async () => {
    if (scope)
      await Promise.all(
        [
          ...financialInvalidationKeys(scope.userId, scope.businessId),
          ["financial-document", scope.userId, scope.businessId],
          ["sales-invoice", scope.userId, scope.businessId],
        ].map((queryKey) => cache.invalidateQueries({ queryKey })),
      );
  };
  if (!scope || !uuidSchema.safeParse(invoiceId).success)
    return <AsyncError title="Invalid invoice." />;
  const sync = data.data?.changes
    .map((row) =>
      row.status === "synchronized"
        ? "Synchronized"
        : row.status + ": " + (row.message || row.label),
    )
    .join(" · ");
  return (
    <>
      <SalesInvoiceDetailView
        key={scope.userId + ":" + scope.businessId + ":" + invoiceId}
        invoiceId={invoiceId}
        businessName={
          data.data?.issues.find(
            (row) =>
              row.transaction.version === doc?.version &&
              [
                "transaction.create",
                "invoice.revise",
                "transaction.payment",
                "transaction.return",
              ].includes(row.operation),
          )?.business.name ??
          session?.businesses.find((row) => row.id === scope.businessId)?.name ??
          "My Business"
        }
        data={
          doc && ["sale", "sales-return", "payment-in"].includes(doc.kind) ? invoice : undefined
        }
        loading={data.isFetching}
        failed={data.isError}
        onRetry={() => {
          void data.refetch();
        }}
        documentLabel={
          doc?.kind === "sales-return"
            ? "Credit Note"
            : doc?.kind === "payment-in"
              ? "Payment In"
              : "Sales Invoice"
        }
        syncNote={sync || "Downloaded document and source facts."}
        actions={
          doc && (
            <>
              <Link to={SALES_INVOICES_PATH}>Sales Invoices</Link>
              <Link to={PARTIES_PATH + "/" + doc.partyId + "?tab=transactions"}>
                Party Transactions
              </Link>
              {doc.kind === "sale" && (
                <>
                  <Link to={CREATE_SALES_INVOICE_PATH + "/" + doc.id + "?mode=duplicate"}>
                    Duplicate
                  </Link>
                  {canWrite && !invoice?.cancellation && (
                    <>
                      <Link to={CREATE_SALES_INVOICE_PATH + "/" + doc.id}>Revise</Link>
                      <Link to={CREATE_CREDIT_NOTE_PATH + "?convertible_id=" + doc.id}>
                        Issue Credit Note
                      </Link>
                    </>
                  )}
                </>
              )}
              {canWrite && !invoice?.cancellation && (
                <Button type="button" variant="neutral" onClick={() => setCancel(doc.id)}>
                  Cancel {doc.kind === "sale" ? "Invoice" : "Document"}
                </Button>
              )}
            </>
          )
        }
        outputActions={
          doc && (
            <>
              <Button
                type="button"
                variant="neutral"
                disabled={output.pending}
                onClick={() => {
                  void output.run(async () => {
                    const result = await desktopAuth.printFinancial({
                      scope,
                      transactionId: doc.id,
                      ...(selectedIssue ? { issueId: selectedIssue } : {}),
                      operation: "pdf",
                    });
                    return !result.cancelled;
                  });
                }}
              >
                Download PDF
              </Button>
              <Button
                type="button"
                variant="neutral"
                disabled={output.pending}
                onClick={() => {
                  void output.run(async () => {
                    const result = await desktopAuth.printFinancial({
                      scope,
                      transactionId: doc.id,
                      ...(selectedIssue ? { issueId: selectedIssue } : {}),
                      operation: "print",
                    });
                    return !result.cancelled;
                  });
                }}
              >
                System Print
              </Button>
            </>
          )
        }
        paymentActions={
          canWrite && doc?.kind === "sale" && !invoice?.cancellation
            ? {
                automaticNumbering: true,
                scope: scope.userId + ":" + scope.businessId,
                partyId: doc.partyId,
                invoiceId: doc.id,
                loadAccounts: async () => (await financial!.banks()).bankAccounts,
                save: async () => {
                  throw new Error("Use local issuance.");
                },
                issue: async (input) => {
                  await financial!.issue({ operation: "payment.issue", input });
                  await invalidate();
                },
              }
            : undefined
        }
      />
      {data.data && (
        <FinancialDocumentHistory
          document={data.data}
          selectedIssue={selectedIssue}
          onSelect={setIssue}
          page={historyPage}
          onPage={setHistoryPage}
        />
      )}
      {cancel && (
        <InvoiceLifecycleDialog
          mode="cancel"
          id={cancel}
          canCancel={canWrite}
          onClose={() => setCancel(undefined)}
          onChooseCancel={() => {}}
          onCancelInvoice={async (transactionId, input) => {
            await financial!.issue({ operation: "transaction.cancel", transactionId, input });
            await invalidate();
          }}
        />
      )}
    </>
  );
}
