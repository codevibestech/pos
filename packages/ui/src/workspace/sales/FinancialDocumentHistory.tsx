import { Link } from "react-router-dom";
import type { FinancialDocument } from "@pos/contracts";
import { formatINR } from "@pos/domain";
import { Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { PagePagination } from "../../components/Pagination.tsx";
import { SALES_INVOICES_PATH } from "./routes.ts";
export function FinancialDocumentHistory({
  document,
  selectedIssue,
  onSelect,
  page,
  onPage,
}: {
  document: FinancialDocument;
  selectedIssue: string | undefined;
  onSelect: (id: string | undefined) => void;
  page: number;
  onPage: (page: number) => void;
}) {
  const history = document.history.revisions,
    pageCount = Math.max(1, Math.ceil(history.length / 10)),
    selectedPage = Math.min(page, pageCount);
  return (
    <section className="grid gap-3 p-4" aria-label="Invoice history and linked transactions">
      <h2 className="font-semibold">Version History</h2>
      <WorkspaceTable
        label="Document versions"
        header={
          <tr>
            <th>Version</th>
            <th>Effective date</th>
            <th>Reason</th>
            <th>Total</th>
            <th>Issued snapshot</th>
          </tr>
        }
      >
        {history.slice((selectedPage - 1) * 10, selectedPage * 10).map((row) => (
          <tr key={row.id}>
            <td>{row.version}</td>
            <td>{row.effectiveDate}</td>
            <td>{row.reason}</td>
            <td>{formatINR(row.transaction.totals.totalPaise)}</td>
            <td>
              {document.issues
                .filter(
                  (issue) =>
                    issue.transaction.version === row.version &&
                    [
                      "transaction.create",
                      "invoice.revise",
                      "transaction.payment",
                      "transaction.return",
                    ].includes(issue.operation),
                )
                .map((issue) => (
                  <Button
                    key={issue.id}
                    variant="neutral"
                    type="button"
                    aria-pressed={selectedIssue === issue.id}
                    onClick={() => onSelect(issue.id)}
                  >
                    Select version {row.version} for output
                  </Button>
                ))}
            </td>
          </tr>
        ))}
      </WorkspaceTable>
      <PagePagination
        page={selectedPage}
        pageInfo={{ totalCount: history.length, perPage: 10 }}
        onPageChange={onPage}
      />
      {selectedIssue && (
        <p role="status">
          Output uses the selected issued snapshot.{" "}
          <Button type="button" onClick={() => onSelect(undefined)}>
            Use current version
          </Button>
        </p>
      )}
      <h2 className="font-semibold">Linked Payments and Returns</h2>
      <WorkspaceTable
        label="Linked documents"
        header={
          <tr>
            <th>Document</th>
            <th>Date</th>
            <th>Amount</th>
            <th>Status</th>
          </tr>
        }
      >
        {document.payments.map((row) => (
          <tr key={row.payment.transaction.id}>
            <td>
              <Link to={SALES_INVOICES_PATH + "/view/" + row.payment.transaction.id}>
                {row.payment.transaction.number}
              </Link>
            </td>
            <td>{row.payment.transaction.date}</td>
            <td>{formatINR(row.allocatedPaise)}</td>
            <td>{row.payment.status}</td>
          </tr>
        ))}
        {document.returns.map((row) => (
          <tr key={row.transaction.id}>
            <td>
              <Link to={SALES_INVOICES_PATH + "/view/" + row.transaction.id}>
                {row.transaction.number}
              </Link>
            </td>
            <td>{row.transaction.date}</td>
            <td>{formatINR(row.transaction.totals.totalPaise)}</td>
            <td>{row.status}</td>
          </tr>
        ))}
        {!document.payments.length && !document.returns.length && (
          <tr>
            <td colSpan={4}>No linked payments or returns.</td>
          </tr>
        )}
      </WorkspaceTable>
    </section>
  );
}
