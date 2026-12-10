import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { uuidv7 } from "uuidv7";
import { ArrowDownUp, Download, Landmark, Plus, Wallet } from "lucide-react";
import type { createApiClient } from "@pos/api-client";
import {
  calendarDaySchema,
  canonicalJson,
  CASH_IN_HAND,
  type BankAccount,
  type BankAccountPreviewDraft,
  type CashBankRow,
  type CashMovementPreview,
  type CreateBankAccountInput,
} from "@pos/contracts";
import { formatINR } from "@pos/domain";
import { AsyncError, ContentSkeleton } from "../../components/AsyncState.tsx";
import { BankAccountDraftDialog } from "../../components/BankAccountDraftDialog.tsx";
import { Button, IconButton } from "../../components/Button.tsx";
import { FormInput, FormTextarea } from "../../components/FormControls.tsx";
import { Modal } from "../../components/Modal.tsx";
import { PreviewField } from "../../components/PreviewDraftDialog.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { dateText, workspaceDateRange } from "../dateRange.ts";
import { DateRangeFilter } from "../DateRangeFilter.tsx";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { BankDetailsDialog, CashMovementDialog } from "./CashBankDialogs.tsx";
import { bankAccountRequest, cashBankCsv, cashBankModeText, cashBankMovementEntry, cashBankTypeLabel, signedPaise } from "./cashBankRecord.ts";
import "./cash-bank.css";

export type CashBankClient = ReturnType<typeof createApiClient>["cashBank"];
/** App-owned data for Cash & Bank: the HTTP client on Web, the local workspace on desktop. */
export type CashBankWorkspace = {
  /** Query/cache scope, normally `userId:businessId`. */
  scope: string;
  /** Cash & Bank is owner-only, for reads as well as writes. */
  owner: boolean;
  client: CashBankClient;
  /** Bank metadata (details, UPI) for the selected account panel, archived included. */
  loadBanks: () => Promise<BankAccount[]>;
  /** Creating a bank account needs a connection; omit to hide the action. */
  createBank?: (input: CreateBankAccountInput) => Promise<unknown>;
};
type OpeningDraft = { kind: "cash-opening" | "opening-correction"; account: string; date: string; amount: string; remarks: string };

const bankDraft = (bank: BankAccount | undefined): BankAccountPreviewDraft | null => bank ? {
  name: bank.name, openingBalance: "", asOfDate: bank.openingEntry?.asOfDate ?? "", addBankDetails: Boolean(bank.details),
  number: bank.details?.accountNumber ?? "", confirmNumber: bank.details?.accountNumber ?? "", holder: bank.details?.accountHolderName ?? "",
  ifsc: bank.details?.ifsc ?? "", bank: bank.details?.bankName ?? "", branch: bank.details?.branchName ?? "", upi: bank.upiId ?? "",
} : null;

export function ConnectedCashBankView({ workspace }: { workspace: CashBankWorkspace }) {
  const { client, owner } = workspace;
  const today = dateText(new Date());
  const cache = useQueryClient();
  const key = ["cash-bank", workspace.scope] as const;
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState(() => params.get("account") ?? CASH_IN_HAND);
  const [period, setPeriod] = useState("Last 30 Days");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [movement, setMovement] = useState<CashMovementPreview | null>(null);
  const [opening, setOpening] = useState<OpeningDraft | null>(null);
  const [creating, setCreating] = useState(false);
  const [details, setDetails] = useState<"view" | "share" | null>(null);
  const [row, setRow] = useState<CashBankRow | null>(null);
  const [archivedVisible, setArchivedVisible] = useState(false);
  const [notice, setNotice] = useState("");
  const action = useUIAction();
  // One retry identity per exact request, so a retried save after a lost response is never recorded twice.
  const retryIds = useRef(new Map<string, { id: string; mutationId: string; openingId: string }>());
  const idsFor = (request: unknown) => {
    const text = canonicalJson(request);
    const known = retryIds.current.get(text);
    if (known) return known;
    const fresh = { id: uuidv7(), mutationId: uuidv7(), openingId: uuidv7() };
    retryIds.current.set(text, fresh);
    return fresh;
  };

  const range = workspaceDateRange(period, today, from, to);
  const invalidRange = period === "Custom" && (!calendarDaySchema.safeParse(from).success || !calendarDaySchema.safeParse(to).success || from > to);
  const summary = useQuery({ ...workspaceReadPolicy, queryKey: [...key, "summary"], enabled: owner, queryFn: () => client.summary() });
  const banks = useQuery({ ...workspaceReadPolicy, queryKey: [...key, "banks"], enabled: owner, queryFn: workspace.loadBanks });
  const statement = useQuery({
    ...workspaceReadPolicy, queryKey: [...key, "statement", selectedId, range.from, range.to], enabled: owner && !invalidRange,
    queryFn: () => client.statement({ account: selectedId, from: range.from, to: range.to }),
  });
  const refresh = () => cache.invalidateQueries({ queryKey: key });

  const accounts = summary.data?.accounts ?? [];
  const active = accounts.filter((account) => !account.archived);
  const selected = accounts.find((account) => account.account === selectedId);
  const bank = banks.data?.find((value) => value.id === selectedId);
  const label = selected?.name ?? "Account unavailable";
  const moveAccounts = useMemo(() => active.map((account) => ({ id: account.account, name: account.name, balance: account.balancePaise })), [active]);
  const rows = useMemo(() => [...(statement.data?.rows ?? [])].reverse(), [statement.data]);

  if (!owner) return <section className="cash-bank-page">
    <WorkspaceHeader title="Cash and Bank" headingClassName="cash-bank-heading" />
    <p className="cash-bank-hint">Cash and Bank balances are available to the business owner.</p>
  </section>;
  if (summary.isPending) return <ContentSkeleton label="Loading cash and bank" />;
  if (summary.isError) return <AsyncError title="Could not load cash and bank balances." onRetry={() => void summary.refetch()} />;

  const select = (id: string) => { setSelectedId(id); setNotice(""); };
  const openMovement = (kind: CashMovementPreview["kind"]) => setMovement({
    sourceId: selected && !selected.archived ? selectedId : CASH_IN_HAND, destinationId: "", kind, date: today, amount: "", remarks: "",
  });
  const saveMovement = (draft: CashMovementPreview) => action.run(async () => {
    const request = cashBankMovementEntry(draft, { id: "", mutationId: "" });
    const { id, mutationId } = idsFor(request);
    await client.createEntry({ ...request, id, mutationId });
    await refresh();
    setNotice(draft.kind === "transfer" ? "Transfer recorded." : "Balance adjustment recorded.");
    return true;
  }, draft).then(Boolean);
  const saveOpening = (draft: OpeningDraft) => action.run(async () => {
    const amountPaise = signedPaise(draft.amount);
    if (amountPaise === null || (draft.kind === "opening-correction" && amountPaise === 0)) throw new Error("Enter a non-zero amount with up to two decimal places; use - to reduce.");
    const request = { kind: draft.kind, account: draft.account, toAccount: null, amountPaise, date: draft.date, remarks: draft.remarks.trim() };
    const { id, mutationId } = idsFor(request);
    await client.createEntry({ ...request, id, mutationId });
    await refresh();
    setNotice(draft.kind === "cash-opening" ? "Cash opening balance recorded." : "Opening correction recorded.");
    return true;
  }, draft);
  const saveBank = (draft: BankAccountPreviewDraft) => action.run(async () => {
    const shape = bankAccountRequest(draft, { id: "", mutationId: "", openingId: "" });
    const ids = idsFor(shape);
    await workspace.createBank!(bankAccountRequest(draft, ids));
    await refresh();
    select(ids.id);
    return true;
  }, draft).then(Boolean);
  const download = () => {
    if (!statement.data || !selected) return;
    const url = URL.createObjectURL(new Blob([cashBankCsv(selected.account === CASH_IN_HAND ? CASH_IN_HAND : selected.name, statement.data)], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "cash-bank-statement.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setNotice("Statement downloaded as CSV.");
  };
  const accountButton = (account: (typeof accounts)[number], icon: typeof Wallet) => {
    const Icon = icon;
    return <Button type="button" className="cash-bank-account" key={account.account} aria-pressed={selectedId === account.account} onClick={() => select(account.account)}>
      <Icon size={18} />
      <span>{account.name}{account.account !== CASH_IN_HAND && banks.data?.find((value) => value.id === account.account)?.details?.accountNumber
        ? <small>{banks.data.find((value) => value.id === account.account)!.details!.accountNumber}</small> : null}</span>
      <strong>{formatINR(account.balancePaise)}</strong>
    </Button>;
  };

  return (
    <section className="cash-bank-page">
      <WorkspaceHeader
        title="Cash and Bank"
        headingClassName="cash-bank-heading"
        actionsClassName="cash-bank-actions"
        actions={<>
          <Button type="button" variant="neutral" onClick={() => openMovement("add")}><Plus size={15} />Add/Reduce Money</Button>
          <Button type="button" variant="neutral" disabled={active.length < 2} title={active.length < 2 ? "Add a bank account to transfer between accounts." : undefined} onClick={() => openMovement("transfer")}>
            <ArrowDownUp size={15} />Transfer Money
          </Button>
          {workspace.createBank && <Button type="button" variant="primary" onClick={() => setCreating(true)}><Plus size={15} />Add New Account</Button>}
        </>}
      />
      <div className="cash-bank-layout">
        <nav className="cash-bank-accounts" aria-label="Cash and bank accounts">
          <div className="cash-bank-total"><span>Total Balance</span><strong>{formatINR(summary.data.totalPaise)}</strong></div>
          <h2>Cash</h2>
          {accountButton(accounts[0]!, Wallet)}
          <div className="cash-bank-account-heading">
            <h2>Bank Accounts</h2>
            {workspace.createBank && <Button type="button" onClick={() => setCreating(true)}>+ Add New Bank</Button>}
          </div>
          {active.filter((account) => account.account !== CASH_IN_HAND).map((account) => accountButton(account, Landmark))}
          {active.length < 2 && <p className="cash-bank-hint">Add a bank account to see its details and transactions.</p>}
          {accounts.some((account) => account.archived) && <>
            <Button type="button" className="cash-bank-link cash-bank-archived-toggle" onClick={() => setArchivedVisible(!archivedVisible)}>
              {archivedVisible ? "Hide archived accounts" : "Show archived accounts"}
            </Button>
            {archivedVisible && accounts.filter((account) => account.archived).map((account) => accountButton(account, Landmark))}
          </>}
        </nav>
        <main className="cash-bank-main">
          <div className="cash-bank-tab">Transactions <span>{label}{selected?.archived ? " (archived)" : ""}</span></div>
          {selected && <div className="cash-bank-account-details">
            {bank && <dl className="cash-bank-facts">
              {[["Account Holder's Name", bank.details?.accountHolderName], ["Account Number", bank.details?.accountNumber], ["IFSC Code", bank.details?.ifsc], ["UPI", bank.upiId]]
                .map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value || "—"}</dd></div>)}
            </dl>}
            <dl className="cash-bank-facts">
              <div><dt>Current balance</dt><dd>{formatINR(selected.balancePaise)}</dd></div>
              <div><dt>Opening date</dt><dd>{selected.openingDate ?? "No opening balance"}</dd></div>
            </dl>
            <div className="cash-bank-detail-actions">
              {bank && <Button type="button" onClick={() => setDetails("share")}>Share Bank Details</Button>}
              {selected.account === CASH_IN_HAND && !selected.openingDate && <Button type="button" onClick={() =>
                setOpening({ kind: "cash-opening", account: CASH_IN_HAND, date: today, amount: "", remarks: "" })}>Set Opening Balance</Button>}
              {selected.openingDate && !selected.archived && <Button type="button" onClick={() =>
                setOpening({ kind: "opening-correction", account: selected.account, date: selected.openingDate!, amount: "", remarks: "" })}>Correct Opening Balance</Button>}
              <Button type="button" disabled={!statement.data || invalidRange} onClick={download}><Download size={14} />Download Statement</Button>
            </div>
          </div>}
          <WorkspaceFilterSection className="cash-bank-filters" label="Cash and bank filters">
            <DateRangeFilter label="Transaction period" fromLabel="From date" toLabel="To date" period={period} from={from} to={to}
              onPeriodChange={setPeriod} onFromChange={setFrom} onToChange={setTo} allowAllDates={false} customLabel="Custom Date Range" wrapPresetLabel invalid={invalidRange} />
            {!selected && <IconButton type="button" aria-label="Download Statement" disabled><Download size={16} /></IconButton>}
          </WorkspaceFilterSection>
          {invalidRange && <p role="alert" className="cash-bank-error">Choose a valid start and end date with the end on or after the start.</p>}
          {notice && <p role="status" className="cash-bank-notice">{notice}</p>}
          {statement.isError ? <AsyncError title="Could not load this statement." onRetry={() => void statement.refetch()} />
            : statement.data && rows.length ? <TableRegion className="cash-bank-table-wrap">
              <WorkspaceTable embedded
                header={<tr>{["Date", "Type", "Txn No", "Party", "Mode", "Paid", "Received", "Balance"].map((c) => <th key={c}>{c}</th>)}</tr>}
                footer={<>
                  <tr><th colSpan={5}>Total</th><td>{formatINR(statement.data.paidPaise)}</td><td>{formatINR(statement.data.receivedPaise)}</td><td>{formatINR(statement.data.closingBalancePaise)}</td></tr>
                  <tr><th colSpan={7}>Balance before {range.from.split("-").reverse().join("-")}</th><td>{formatINR(statement.data.openingBalancePaise)}</td></tr>
                </>}
              >
                {rows.map((value) => <tr key={value.id} onClick={() => setRow(value)} className="cash-bank-transaction-row">
                  <td>{value.date.split("-").reverse().join("-")}</td>
                  <td><Button type="button" className="cash-bank-link" onClick={() => setRow(value)}>{cashBankTypeLabel[value.type]}</Button></td>
                  <td>{value.number ?? "—"}</td>
                  <td>{value.partyName ?? "—"}</td>
                  <td>{cashBankModeText(value)}</td>
                  <td>{value.paidPaise ? formatINR(value.paidPaise) : "—"}</td>
                  <td>{value.receivedPaise ? formatINR(value.receivedPaise) : "—"}</td>
                  <td>{formatINR(value.balancePaise)}</td>
                </tr>)}
              </WorkspaceTable>
            </TableRegion>
            : statement.isPending && !invalidRange ? <ContentSkeleton label="Loading statement" cards={1} />
            : <div className="cash-bank-empty">
              <Wallet size={45} strokeWidth={1.3} />
              <h2>{selected ? "No Transactions" : "Account unavailable"}</h2>
              <p>{selected ? "You don’t have any transactions in the selected period." : "Select an account from the list."}</p>
            </div>}
          <p className="cash-bank-session-note">
            Balances come from opening balances, payments on invoices and Payment In/Out, cancellations and the entries recorded here.
          </p>
        </main>
      </div>
      {creating && workspace.createBank && <BankAccountDraftDialog
        initial={{ name: "", openingBalance: "", asOfDate: today, addBankDetails: false, number: "", confirmNumber: "", holder: "", ifsc: "", bank: "", branch: "", upi: "" }}
        className="cash-bank-dialog" latestDate={today} onSave={saveBank} onClose={() => setCreating(false)} />}
      {details && bank && <BankDetailsDialog account={bankDraft(bank)!} sharing onEdit={() => setDetails(null)} onDelete={() => setDetails(null)} onClose={() => setDetails(null)} />}
      {movement && <CashMovementDialog live initial={movement} accounts={moveAccounts} onSave={saveMovement} onClose={() => setMovement(null)} />}
      {opening && <Modal title={opening.kind === "cash-opening" ? "Cash in hand opening balance" : `Correct opening balance — ${label}`} className="cash-bank-dialog" onClose={() => { if (!action.pending) setOpening(null); }}>
        <WorkspaceForm className="cash-bank-modal-body" inert={action.pending} onSubmit={() => saveOpening(opening)} onSaved={() => setOpening(null)}>
          <PreviewField label="Date">
            <FormInput type="date" max={today} value={opening.date} readOnly={opening.kind === "opening-correction"}
              onChange={(event) => setOpening({ ...opening, date: event.target.value })} />
          </PreviewField>
          <PreviewField label={opening.kind === "cash-opening" ? "Opening balance (₹)" : "Change to opening balance (₹)"}>
            <FormInput inputMode="decimal" autoComplete="off" placeholder="0.00" value={opening.amount} onChange={(event) => setOpening({ ...opening, amount: event.target.value })} />
          </PreviewField>
          <PreviewField label="Remarks">
            <FormTextarea rows={2} maxLength={1000} value={opening.remarks} onChange={(event) => setOpening({ ...opening, remarks: event.target.value })} />
          </PreviewField>
          <p className="cash-bank-hint">
            {opening.kind === "cash-opening"
              ? "Recorded once. Use Correct Opening Balance later to change it."
              : "The original opening stays. This records the difference on the opening date; use - to reduce."}
          </p>
          <footer>
            <Button type="button" onClick={() => setOpening(null)} disabled={action.pending}>Cancel</Button>
            <Button type="submit" className="cash-bank-primary" pending={action.pending}>Save</Button>
          </footer>
        </WorkspaceForm>
      </Modal>}
      {row && <Modal title={`${cashBankTypeLabel[row.type]}${row.number ? " — " + row.number : ""}`} className="cash-bank-dialog" onClose={() => setRow(null)}>
        <div className="cash-bank-modal-body">
          <dl className="cash-bank-facts">
            {[["Account", label], ["Date", row.date], ["Party", row.partyName ?? "—"], ["Mode", cashBankModeText(row)], ["Paid", formatINR(row.paidPaise)],
              ["Received", formatINR(row.receivedPaise)], ["Balance after entry", formatINR(row.balancePaise)], ["Remarks", row.remarks || "—"]]
              .map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
          </dl>
          <p className="cash-bank-hint">Recorded entries cannot be edited. Record another entry to undo one; cancel an invoice or payment from its own page.</p>
        </div>
        <footer><Button type="button" onClick={() => setRow(null)}>Close</Button></footer>
      </Modal>}
    </section>
  );
}
