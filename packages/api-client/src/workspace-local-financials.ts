import * as C from "@pos/contracts";
import { AGEING_BUCKETS, ageingBucket, invoiceOutstandingPaise, sumPaise } from "@pos/domain";
import {
  LocalWorkspaceModel,
  localCompare,
  localInvalid,
  localPage,
  localRequired,
} from "./workspace-local-model.ts";

import {localChangeSummaries} from './workspace-conflicts.ts';
import { financialSources as sources } from "./workspace-financial-sources.ts";

function transactionView(
  model: LocalWorkspaceModel,
  transaction: C.PostedTransaction,
  data = sources(model),
) {
  const cancellation = data.cancelled.get(transaction.id);
  const invoice = ["sale", "purchase"].includes(transaction.kind);
  const payment = ["payment-in", "payment-out"].includes(transaction.kind);
  const allocated = sumPaise(
    data.allocations
      .filter(
        (row) =>
          (payment ? row.paymentId : row.transactionId) === transaction.id &&
          !data.cancelled.has(row.paymentId),
      )
      .map((row) => row.amountPaise),
  );
  const remainingPaise =
    cancellation || !invoice
      ? 0
      : invoiceOutstandingPaise(
          transaction.totals.totalPaise,
          transaction.payments.map((row) => row.amountPaise),
          [allocated],
          data.documents
            .filter(
              (row) =>
                row.sourceId === transaction.id &&
                ["sales-return", "purchase-return"].includes(row.kind) &&
                !data.cancelled.has(row.id),
            )
            .map((row) => row.totals.totalPaise),
        );
  const settledPaise =
    cancellation || !invoice ? 0 : sumPaise([transaction.totals.totalPaise, -remainingPaise]);
  return C.transactionResponseSchema.parse({
    transaction,
    cancellation: cancellation
      ? { id: cancellation.id, date: cancellation.date, reason: cancellation.reason }
      : null,
    remainingPaise,
    settledPaise,
    unallocatedPaise:
      cancellation || !payment ? 0 : sumPaise([transaction.totals.totalPaise, -allocated]),
    isOverdue:
      !cancellation &&
      remainingPaise > 0 &&
      transaction.dueDate !== null &&
      transaction.dueDate < model.today(),
    status: cancellation
      ? "cancelled"
      : !invoice
        ? "posted"
        : !remainingPaise
          ? "paid"
          : !settledPaise
            ? "unpaid"
            : "partial",
  });
}
function transactionList(model: LocalWorkspaceModel, input: unknown) {
  const query = C.transactionsQuerySchema.parse(input),
    data = sources(model);
  if (query.partyId) model.party(query.partyId);
  const rows = data.documents
    .map((row) => transactionView(model, row, data))
    .filter((row) => {
      const doc = row.transaction;
      return (
        (!query.partyId || doc.partyId === query.partyId) &&
        (!query.kind || doc.kind === query.kind) &&
        (!query.startDate || doc.date >= query.startDate) &&
        (!query.endDate || doc.date <= query.endDate) &&
        (!query.status || row.status === query.status) &&
        (!query.overdue || row.isOverdue === (query.overdue === "true")) &&
        (!query.search ||
          [doc.number, doc.partyNameSnapshot].some((value) =>
            value.toLowerCase().includes(query.search!.toLowerCase()),
          ))
      );
    });
  type Row = (typeof rows)[number];
  const value = (row: Row) =>
    query.sortBy === "partyName"
      ? row.transaction.partyNameSnapshot.toLowerCase()
      : query.sortBy === "number"
        ? row.transaction.number.toLowerCase()
        : query.sortBy === "totalPaise"
          ? row.transaction.totals.totalPaise
          : query.sortBy === "remainingPaise"
            ? row.remainingPaise
            : row.transaction[query.sortBy];
  rows.sort((a, b) => {
    const left = value(a),
      right = value(b);
    const comparison =
      left === right
        ? 0
        : left === null
          ? 1
          : right === null
            ? -1
            : (left < right ? -1 : 1) * (query.sortDirection === "asc" ? 1 : -1);
    return comparison || localCompare(a.transaction.id, b.transaction.id);
  });
  const active = rows.filter((row) => row.status !== "cancelled");
  return C.transactionsResponseSchema.parse({
    transactions: localPage(rows, query),
    totalCount: rows.length,
    page: query.page,
    perPage: query.perPage,
    summary: {
      activeCount: active.length,
      cancelledCount: rows.length - active.length,
      totalPaise: sumPaise(active.map((row) => row.transaction.totals.totalPaise)),
      settledPaise: sumPaise(rows.map((row) => row.settledPaise)),
      remainingPaise: sumPaise(rows.map((row) => row.remainingPaise)),
      overduePaise: sumPaise(rows.filter((row) => row.isOverdue).map((row) => row.remainingPaise)),
      cancelledTotalPaise: sumPaise(
        rows
          .filter((row) => row.status === "cancelled")
          .map((row) => row.transaction.totals.totalPaise),
      ),
    },
  });
}
function ledger(model: LocalWorkspaceModel, id: unknown, input: unknown) {
  const partyId = C.uuidSchema.parse(id);
  model.party(partyId);
  const query = C.partyLedgerQuerySchema.parse(input),
    startDate = query.startDate ?? "0001-01-01",
    endDate = query.endDate ?? model.today();
  if (startDate > endDate) localInvalid("Invalid ledger date range.");
  const rows = model.ledger
    .filter((row) => row.partyId === partyId && row.date <= endDate)
    .sort(
      (a, b) =>
        localCompare(a.date, b.date) ||
        (a.source === b.source ? 0 : a.source === "party-opening" ? -1 : 1) ||
        localCompare(a.createdAt, b.createdAt) ||
        localCompare(a.id, b.id),
    );
  let running = 0;
  const entries = rows
    .map((row) => {
      running = sumPaise([running, row.amountPaise]);
      return {
        id: row.id,
        date: row.date,
        kind: row.kind,
        referenceId: row.referenceId,
        note: row.note,
        amountPaise: row.amountPaise,
        runningBalancePaise: running,
      };
    })
    .filter((row) => row.date >= startDate);
  return C.partyLedgerResponseSchema.parse({
    partyId,
    startDate,
    endDate,
    openingBalancePaise: sumPaise(
      rows.filter((row) => row.date < startDate).map((row) => row.amountPaise),
    ),
    closingBalancePaise: sumPaise(rows.map((row) => row.amountPaise)),
    entries: localPage(entries, query),
    totalCount: entries.length,
    page: query.page,
    perPage: query.perPage,
  });
}
function report(model: LocalWorkspaceModel, input: unknown, ageing: boolean) {
  const query = C.financialReportQuerySchema.parse(input),
    asOfDate = query.asOfDate ?? model.today(),
    data = sources(model, asOfDate);
  if (query.partyId) model.party(query.partyId);
  const parties = new Map(
    model
      .all("party", C.partySchema)
      .filter(
        (row) =>
          (!query.partyId || row.id === query.partyId) &&
          (!query.categoryId || row.categoryId === query.categoryId),
      )
      .map((row) => [row.id, row]),
  );
  const active = data.documents.filter(
      (row) => parties.has(row.partyId) && !data.cancelled.has(row.id),
    ),
    activeIds = new Set(active.map((row) => row.id)),
    invoiceKind = query.direction === "receivable" ? "sale" : "purchase",
    paymentKind = query.direction === "receivable" ? "payment-in" : "payment-out",
    paymentIds = new Set(active.filter((row) => row.kind === paymentKind).map((row) => row.id));
  const allocations = data.allocations.filter(
    (row) => paymentIds.has(row.paymentId) && activeIds.has(row.transactionId),
  );
  const invoices = active
    .filter((row) => row.kind === invoiceKind)
    .map((row) => {
      const initialPaidPaise = sumPaise(row.payments.map((part) => part.amountPaise)),
        allocatedPaise = sumPaise(
          allocations
            .filter((part) => part.transactionId === row.id)
            .map((part) => part.amountPaise),
        ),
        returnedPaise = sumPaise(
          active
            .filter(
              (part) =>
                part.sourceId === row.id && ["sales-return", "purchase-return"].includes(part.kind),
            )
            .map((part) => part.totals.totalPaise),
        ),
        outstandingPaise = invoiceOutstandingPaise(
          row.totals.totalPaise,
          [initialPaidPaise],
          [allocatedPaise],
          [returnedPaise],
        ),
        daysPastDue =
          row.dueDate === null
            ? null
            : (Date.parse(asOfDate + "T00:00:00Z") - Date.parse(row.dueDate + "T00:00:00Z")) /
              86400000;
      return {
        transactionId: row.id,
        partyId: row.partyId,
        partyName: parties.get(row.partyId)!.name,
        number: row.number,
        date: row.date,
        dueDate: row.dueDate,
        daysPastDue,
        totalPaise: row.totals.totalPaise,
        initialPaidPaise,
        allocatedPaise,
        returnedPaise,
        outstandingPaise,
      };
    })
    .filter((row) => row.outstandingPaise > 0)
    .sort(
      (a, b) =>
        (a.dueDate === b.dueDate
          ? 0
          : a.dueDate === null
            ? 1
            : b.dueDate === null
              ? -1
              : localCompare(a.dueDate, b.dueDate)) ||
        localCompare(a.date, b.date) ||
        localCompare(a.transactionId, b.transactionId),
    );
  const bucketTotals = (rows: typeof invoices) =>
    Object.fromEntries(
      AGEING_BUCKETS.map((bucket) => [
        bucket.id,
        sumPaise(
          rows
            .filter((row) => ageingBucket(row.daysPastDue) === bucket.id)
            .map((row) => row.outstandingPaise),
        ),
      ]),
    );
  const summary = {
    invoiceCount: invoices.length,
    partyCount: new Set(invoices.map((row) => row.partyId)).size,
    totalOutstandingPaise: sumPaise(invoices.map((row) => row.outstandingPaise)),
    overduePaise: sumPaise(
      invoices.filter((row) => (row.daysPastDue ?? 0) > 0).map((row) => row.outstandingPaise),
    ),
    buckets: bucketTotals(invoices),
    unallocatedPaymentPaise: sumPaise(
      active
        .filter((row) => row.kind === paymentKind)
        .map((row) =>
          Math.max(
            0,
            sumPaise([
              row.totals.totalPaise,
              -sumPaise(
                allocations
                  .filter((part) => part.paymentId === row.id)
                  .map((part) => part.amountPaise),
              ),
            ]),
          ),
        ),
    ),
  };
  const metadata = {
    scope: "posted-invoices",
    asOfDate,
    direction: query.direction,
    page: query.page,
    perPage: query.perPage,
    summary,
  };
  if (!ageing)
    return C.outstandingResponseSchema.parse({
      ...metadata,
      totalCount: invoices.length,
      invoices: localPage(invoices, query),
    });
  const rows = [...new Set(invoices.map((row) => row.partyId))]
    .map((partyId) => {
      const rows = invoices.filter((row) => row.partyId === partyId);
      return {
        partyId,
        partyName: parties.get(partyId)!.name,
        invoiceCount: rows.length,
        totalOutstandingPaise: sumPaise(rows.map((row) => row.outstandingPaise)),
        buckets: bucketTotals(rows),
      };
    })
    .sort(
      (a, b) =>
        localCompare(a.partyName.toLowerCase(), b.partyName.toLowerCase()) ||
        localCompare(a.partyId, b.partyId),
    );
  return C.ageingResponseSchema.parse({
    ...metadata,
    totalCount: rows.length,
    parties: localPage(rows, query),
  });
}

export function localFinancialDocument(model:LocalWorkspaceModel,id:string):C.FinancialDocument{
 const data=sources(model),original=localRequired(model.all('transaction',C.postedTransactionSchema).find(row=>row.id===id));
 const revisions=model.all('transaction-revision',C.invoiceRevisionFactSchema).filter(row=>row.transactionId===id).map(({transactionId:_transactionId,...row})=>row);
 const history=[{id:original.id,version:1,effectiveDate:original.date,reason:'Created',actorId:original.createdByUserId,createdAt:original.createdAt,transaction:original},...revisions].sort((a,b)=>b.version-a.version);
 const ids=new Set([id,...data.documents.filter(row=>row.sourceId===id).map(row=>row.id)]);
 const payments=data.documents.filter(row=>data.allocations.some(part=>part.transactionId===id&&part.paymentId===row.id)).map(row=>{
   ids.add(row.id);return {payment:transactionView(model,row,data),allocatedPaise:sumPaise(data.allocations.filter(part=>part.transactionId===id&&part.paymentId===row.id).map(part=>part.amountPaise))};
 });
 const summaries=localChangeSummaries(model.data);
 const issueStates:C.FinancialDocument['issueStates']=[];
 const issues=new Map(model.all('financial-issue',C.financialIssueSchema).filter(row=>row.transaction.id===id).map(row=>[row.id,row]));
 for(const entry of model.data.commands)if(C.isFinancialCommand(entry.save.command.operation)){
  const issued=C.financialIssueSchema.parse((entry.save.command.payload as {issued:unknown}).issued);if(issued.transaction.id===id){issues.set(issued.id,issued);const summary=summaries.find(row=>row.mutationId===entry.save.command.mutationId);if(summary)issueStates.push({...summary,issueId:issued.id});}
 }
 return C.financialDocumentSchema.parse({invoice:transactionView(model,localRequired(data.documents.find(row=>row.id===id)),data),
 history:{transactionId:id,currentVersion:history[0]!.version,page:1,perPage:100,totalCount:history.length,revisions:history},
 payments,issueStates,returns:data.documents.filter(row=>row.sourceId===id).map(row=>transactionView(model,row,data)),issues:[...issues.values()],changes:localChangeSummaries(model.data).filter(row=>ids.has(row.resourceId))});
}
export function localFinancialOutput(document:C.FinancialDocument,issueId?:string):C.FinancialOutput{
 const transaction=document.invoice.transaction;
 const issued=issueId?localRequired(document.issues.find(row=>row.id===issueId)):
  [...document.issues].reverse().find(row=>['transaction.create','transaction.payment','transaction.return','invoice.revise'].includes(row.operation)&&row.transaction.version===transaction.version)??null;
 if(issued&&issued.transaction.id!==transaction.id)localInvalid('Choose an issued snapshot of this document.');
 const changes=document.changes,failed=changes.find(row=>['blocked','conflict','rejected'].includes(row.status));
 const issueChange=issued?[...document.issueStates].reverse().find(row=>row.issueId===issued.id):undefined;
 const state=issueChange?.status==='resolved'?'Locally voided or replaced; review saved changes before use':failed?`${failed.status}: ${failed.message}`:changes.some(row=>row.status==='pending')?'Pending synchronization':changes.some(row=>row.status==='accepted')?'Accepted; download pending':'Synchronized document';
 return C.financialOutputSchema.parse({transaction:issued?.transaction??transaction,issued,state,cancelled:!!document.invoice.cancellation});
}

export function readLocalFinancials(
  model: LocalWorkspaceModel,
  operation: string,
  args: unknown[],
) {
  const code = C.financialReadOperationSchema.parse(operation);
  if (args.length > (code === "ledger" ? 2 : 1)) localInvalid("Invalid financial read arguments.");
  if(code==="document")return localFinancialDocument(model,C.uuidSchema.parse(args[0]));
  if (code === "transactions") return transactionList(model, args[0] ?? {});
  if (code === "ledger") return ledger(model, args[0], args[1] ?? {});
  if (code === "transaction") {
    const id = C.uuidSchema.parse(args[0]),
      data = sources(model);
    return transactionView(model, localRequired(data.documents.find((row) => row.id === id)), data);
  }
  return report(model, args[0] ?? {}, code === "ageing");
}
