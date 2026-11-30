import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { uuidv7 } from "uuidv7";
import { ArrowDownUp, Download, Landmark, Plus, Wallet } from "lucide-react";
import {
  calendarDaySchema,
  type BankAccountPreviewDraft,
  type CashMovementPreview,
} from "@pos/contracts";
import {
  cashAccountEffect,
  formatINR,
  formatScaledInteger,
  parseExactScaledDecimal,
  sumPaise,
} from "@pos/domain";
import { BankAccountDraftDialog } from "../../components/BankAccountDraftDialog.tsx";
import { Modal } from "../../components/Modal.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { dateText, workspaceDatePresets, workspaceDateRange } from "../dateRange.ts";
import {
  BankDetailsDialog,
  CashMovementDialog,
  CashAdjustmentDetails,
} from "./CashBankDialogs.tsx";
import "./cash-bank.css";

type Account = { id: string; draft: BankAccountPreviewDraft; archived: boolean };
type Movement = CashMovementPreview & { id: string; number: number; amountPaise: number };
type StatementRow = {
  id: string;
  date: string;
  type: string;
  number: string;
  paid: number;
  received: number;
  balance: number;
  remarks: string;
  movement?: Movement;
};
const kindLabel = { add: "Add Money", reduce: "Reduce Money", transfer: "Transfer Money" };
const emptyBank = (today: string): BankAccountPreviewDraft => ({
  name: "",
  openingBalance: "",
  asOfDate: today,
  addBankDetails: false,
  number: "",
  confirmNumber: "",
  holder: "",
  ifsc: "",
  bank: "",
  branch: "",
  upi: "",
});
const paise = (value: string) => {
  if (!value.trim()) return 0;
  const parsed = parseExactScaledDecimal(value, 2);
  if (parsed === null) throw new Error("Enter a valid amount with up to two decimal places.");
  return parsed;
};

export function CashBankView() {
  const today = dateText(new Date());
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState(
    () => params.get("account") ?? (params.get("txn_type") === "cash" ? "cash" : "unlinked"),
  );
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [period, setPeriod] = useState("Last 30 Days");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [editor, setEditor] = useState<Account | "new" | null>(null);
  const [details, setDetails] = useState<"view" | "share" | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);
  const [movementDraft, setMovementDraft] = useState<CashMovementPreview | null>(null);
  const [transaction, setTransaction] = useState<StatementRow | null>(null);
  const [archivedVisible, setArchivedVisible] = useState(false);
  const [notice, setNotice] = useState("");
  const [bankFactsOpen, setBankFactsOpen] = useState(false);
  const action = useUIAction();
  const exportAction = useUIAction();
  const activeAccounts = accounts.filter((a) => !a.archived);
  const selected = activeAccounts.find((a) => a.id === selectedId);
  const selectionMissing = !selected && !["cash", "unlinked"].includes(selectedId);
  const label =
    selected?.draft.name ?? (selectedId === "cash" ? "Cash in hand" : "Unlinked Transactions");
  const range = workspaceDateRange(period, today, from, to);
  const invalidRange =
    period === "Custom" &&
    (!calendarDaySchema.safeParse(from).success ||
      !calendarDaySchema.safeParse(to).success ||
      from > to);
  const balance = (id: string) =>
    sumPaise([
      ...accounts.filter((a) => a.id === id).map((a) => paise(a.draft.openingBalance)),
      ...movements.map((m) => cashAccountEffect(m, id)),
    ]);
  // Archived accounts retain underlying facts and remain part of the combined total.
  const totalBalance = sumPaise(["cash", "unlinked", ...accounts.map((a) => a.id)].map(balance));
  const rows = useMemo(() => {
    const entries: StatementRow[] = [];
    if (selected?.draft.openingBalance.trim()) {
      const value = paise(selected.draft.openingBalance);
      entries.push({
        id: `opening-${selected.id}`,
        date: selected.draft.asOfDate,
        type: "Add Money",
        number: "Opening",
        paid: 0,
        received: value,
        balance: 0,
        remarks: "Opening Balance",
      });
    }
    for (const movement of movements) {
      const effect = cashAccountEffect(movement, selectedId);
      if (effect)
        entries.push({
          id: movement.id,
          date: movement.date,
          type: kindLabel[movement.kind],
          number: String(movement.number),
          paid: effect < 0 ? -effect : 0,
          received: effect > 0 ? effect : 0,
          balance: 0,
          remarks: movement.remarks,
          movement,
        });
    }
    entries.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.number === "Opening"
          ? -1
          : b.number === "Opening"
            ? 1
            : Number(a.number) - Number(b.number)),
    );
    let running = 0;
    for (const row of entries) {
      running = sumPaise([running, row.received, -row.paid]);
      row.balance = running;
    }
    return entries.reverse();
  }, [selected, movements, selectedId]);
  const visible = invalidRange
    ? []
    : rows.filter((row) => row.date >= range.from && row.date <= range.to);
  const paid = sumPaise(visible.map((row) => row.paid));
  const received = sumPaise(visible.map((row) => row.received));
  const moveAccounts = [
    { id: "cash", name: "Cash", balance: balance("cash") },
    ...activeAccounts.map((a) => ({ id: a.id, name: a.draft.name, balance: balance(a.id) })),
  ];
  const select = (id: string) => {
    setSelectedId(id);
    setNotice("");
  };
  const openMovement = (kind: CashMovementPreview["kind"]) =>
    setMovementDraft({
      sourceId:
        kind === "transfer" && selectedId === "unlinked"
          ? "cash"
          : selectionMissing
            ? "cash"
            : selectedId,
      destinationId: "",
      kind,
      date: today,
      amount: "",
      remarks: "",
    });
  const saveAccount = (draft: BankAccountPreviewDraft) => {
    const clean = draft.addBankDetails
      ? draft
      : {
          ...draft,
          number: "",
          confirmNumber: "",
          holder: "",
          ifsc: "",
          bank: "",
          branch: "",
          upi: "",
        };
    if (editor === "new") sumPaise([totalBalance, paise(clean.openingBalance)]);
    const id = editor === "new" ? uuidv7() : editor!.id;
    setAccounts((current) =>
      editor === "new"
        ? [...current, { id, draft: clean, archived: false }]
        : current.map((a) => (a.id === id ? { ...a, draft: clean } : a)),
    );
    select(id);
    return true;
  };
  const exportRevision = useMemo(() => ({}), [selectedId, period, from, to, accounts, movements]);
  const download = () =>
    exportAction.run(() => {
      if (invalidRange || selectionMissing) return false;
      const cell = (value: string) =>
        `"${(/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replaceAll('"', '""')}"`;
      const data = [
        ["Session preview statement", label],
        ["From", range.from, "To", range.to],
        [
          "DATE",
          "TYPE",
          "TXN NO",
          "PARTY",
          "MODE",
          "PAID (INR)",
          "RECEIVED (INR)",
          "BALANCE (INR)",
          "REMARKS",
        ],
        ...visible.map((row) => [
          row.date,
          row.type,
          row.number,
          "",
          selectedId === "cash" ? "Cash" : "Bank Transfer",
          formatScaledInteger(row.paid, 2),
          formatScaledInteger(row.received, 2),
          formatScaledInteger(row.balance, 2),
          row.remarks,
        ]),
        ["", "", "", "", "Total", formatScaledInteger(paid, 2), formatScaledInteger(received, 2)],
      ];
      const url = URL.createObjectURL(
        new Blob(["\uFEFF", data.map((row) => row.map(cell).join(",")).join("\r\n")], {
          type: "text/csv;charset=utf-8;",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "cash-bank-preview-statement.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setNotice("Preview statement downloaded as CSV.");
      return true;
    }, exportRevision);

  return (
    <section className="cash-bank-page">
      <header>
        <div className="cash-bank-heading">
          <h1>Cash and Bank</h1>
          <span>Session preview</span>
        </div>
        <div className="cash-bank-actions">
          <button type="button" onClick={() => openMovement("add")}>
            <Plus size={15} />
            Add/Reduce Money
          </button>
          <button type="button" onClick={() => openMovement("transfer")}>
            <ArrowDownUp size={15} />
            Transfer Money
          </button>
          <button type="button" className="cash-bank-primary" onClick={() => setEditor("new")}>
            <Plus size={15} />
            Add New Account
          </button>
        </div>
      </header>
      <div className="cash-bank-layout">
        <nav className="cash-bank-accounts" aria-label="Cash and bank accounts">
          <div className="cash-bank-total">
            <span>Total Balance</span>
            <strong>{formatINR(totalBalance)}</strong>
          </div>
          <h2>Cash</h2>
          <button
            type="button"
            className="cash-bank-account"
            aria-pressed={selectedId === "cash"}
            onClick={() => select("cash")}
          >
            <Wallet size={18} />
            <span>Cash in hand</span>
            <strong>{formatINR(balance("cash"))}</strong>
          </button>
          <div className="cash-bank-account-heading">
            <h2>Bank Accounts</h2>
            <button type="button" onClick={() => setEditor("new")}>
              + Add New Bank
            </button>
          </div>
          <button
            type="button"
            className="cash-bank-account"
            aria-pressed={selectedId === "unlinked"}
            onClick={() => select("unlinked")}
          >
            <Landmark size={18} />
            <span>Unlinked Transactions</span>
            <strong>{formatINR(balance("unlinked"))}</strong>
          </button>
          {activeAccounts.map((a) => (
            <button
              type="button"
              className="cash-bank-account"
              key={a.id}
              aria-pressed={selectedId === a.id}
              onClick={() => select(a.id)}
            >
              <Landmark size={18} />
              <span>
                {a.draft.name}
                <small>{a.draft.number}</small>
              </span>
              <strong>{formatINR(balance(a.id))}</strong>
            </button>
          ))}
          {!activeAccounts.length && (
            <p className="cash-bank-hint">
              Add a bank account to see its details and transactions.
            </p>
          )}
          {accounts.some((a) => a.archived) && (
            <>
              <button
                type="button"
                className="cash-bank-link cash-bank-archived-toggle"
                onClick={() => setArchivedVisible(!archivedVisible)}
              >
                {archivedVisible ? "Hide deleted accounts" : "Show deleted accounts"}
              </button>
              {archivedVisible &&
                accounts
                  .filter((a) => a.archived)
                  .map((a) => (
                    <div className="cash-bank-archived" key={a.id}>
                      <span>{a.draft.name}</span>
                      <button
                        type="button"
                        disabled={action.pending}
                        onClick={() =>
                          void action.run(() => {
                            setAccounts((current) =>
                              current.map((item) =>
                                item.id === a.id ? { ...item, archived: false } : item,
                              ),
                            );
                            select(a.id);
                          }, a)
                        }
                      >
                        Restore
                      </button>
                    </div>
                  ))}
            </>
          )}
        </nav>
        <main className="cash-bank-main">
          <div className="cash-bank-tab">
            Transactions <span>{selectionMissing ? "Account unavailable" : label}</span>
          </div>
          {selected && (
            <div
              className={
                "cash-bank-account-details" + (bankFactsOpen ? " cash-bank-facts-open" : "")
              }
            >
              <button
                className="cash-bank-facts-toggle cash-bank-link"
                type="button"
                aria-expanded={bankFactsOpen}
                onClick={() => setBankFactsOpen(!bankFactsOpen)}
              >
                {bankFactsOpen ? "Hide bank details" : "Show bank details"}
              </button>
              <dl className="cash-bank-facts">
                {[
                  ["Account Holder's Name", selected.draft.holder],
                  ["Account Name", selected.draft.name],
                  ["Account Number", selected.draft.number],
                  ["IFSC Code", selected.draft.ifsc],
                  ["UPI", selected.draft.upi],
                  [
                    "Bank & Branch",
                    [selected.draft.bank, selected.draft.branch].filter(Boolean).join(" · "),
                  ],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value || "—"}</dd>
                  </div>
                ))}
              </dl>
              <div className="cash-bank-detail-actions">
                <button type="button" onClick={() => setDetails("view")}>
                  Update Bank Details
                </button>
                <button type="button" onClick={() => setDetails("share")}>
                  Share Bank Details
                </button>
                <button
                  type="button"
                  disabled={exportAction.pending || invalidRange}
                  onClick={() => void download()}
                >
                  <Download size={14} />
                  Download Statement
                </button>
              </div>
            </div>
          )}
          <div className="cash-bank-filters">
            <label>
              <span className="sr-only">Transaction period</span>
              <select
                aria-label="Transaction period"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                {workspaceDatePresets
                  .filter((p) => p !== "All Dates")
                  .map((p) => (
                    <option key={p} value={p}>
                      {p === "Custom" ? "Custom Date Range" : p}
                    </option>
                  ))}
              </select>
            </label>
            {period === "Custom" && (
              <>
                <label>
                  From
                  <input
                    type="date"
                    aria-label="From date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    aria-invalid={invalidRange}
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    aria-label="To date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    aria-invalid={invalidRange}
                  />
                </label>
              </>
            )}
            {!selected && (
              <button
                type="button"
                aria-label="Download Statement"
                title="Download preview statement (CSV)"
                disabled={exportAction.pending || invalidRange || selectionMissing}
                onClick={() => void download()}
              >
                <Download size={16} />
              </button>
            )}
          </div>
          {invalidRange && (
            <p role="alert" className="cash-bank-error">
              Choose a valid start and end date with the end on or after the start.
            </p>
          )}
          {notice && (
            <p role="status" className="cash-bank-notice">
              {notice}
            </p>
          )}
          {visible.length && !selectionMissing ? (
            <div className="cash-bank-table-wrap">
              <table>
                <thead>
                  <tr>
                    {["Date", "Type", "Txn No", "Party", "Mode", "Paid", "Received", "Balance"].map(
                      (c) => (
                        <th key={c}>{c}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setTransaction(row)}
                      className="cash-bank-transaction-row"
                    >
                      <td>{row.date.split("-").reverse().join("-")}</td>
                      <td>
                        <button
                          type="button"
                          className="cash-bank-link"
                          onClick={() => setTransaction(row)}
                        >
                          {row.type}
                        </button>
                      </td>
                      <td>{row.number}</td>
                      <td>—</td>
                      <td>{selectedId === "cash" ? "Cash" : "Bank Transfer"}</td>
                      <td>{row.paid ? formatINR(row.paid) : "—"}</td>
                      <td>{row.received ? formatINR(row.received) : "—"}</td>
                      <td>{formatINR(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={5}>Total</th>
                    <td>{formatINR(paid)}</td>
                    <td>{formatINR(received)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="cash-bank-empty">
              <Wallet size={45} strokeWidth={1.3} />
              <h2>{selectionMissing ? "Account unavailable" : "No Transactions"}</h2>
              <p>
                {selectionMissing
                  ? "Select an account from the list."
                  : "You don’t have any transactions in the selected period."}
              </p>
            </div>
          )}
          <p className="cash-bank-session-note">
            Changes stay in this session and reset on reload. Bank connection and ledger posting are
            not connected.
          </p>
        </main>
      </div>
      {editor && (
        <BankAccountDraftDialog
          key={editor === "new" ? "new" : editor.id}
          initial={editor === "new" ? emptyBank(today) : editor.draft}
          editing={editor !== "new"}
          lockOpening={editor !== "new"}
          className="cash-bank-dialog"
          saveLabel="Save Preview"
          latestDate={today}
          onSave={saveAccount}
          onClose={() => setEditor(null)}
        />
      )}
      {details && selected && (
        <BankDetailsDialog
          account={selected.draft}
          sharing={details === "share"}
          onClose={() => setDetails(null)}
          onEdit={() => {
            setDetails(null);
            setEditor(selected);
          }}
          onDelete={() => {
            setDetails(null);
            setDeleting(selected);
          }}
        />
      )}
      {deleting && (
        <ConfirmationDialog
          title="Delete preview account?"
          description="This hides the account from the active list. Its opening balance and transactions are retained, and you can restore it from deleted accounts. No real bank account is closed."
          confirmLabel="Delete Preview"
          pending={action.pending}
          onClose={() => {
            if (!action.pending) setDeleting(null);
          }}
          onConfirm={() =>
            void action.run(() => {
              setAccounts((current) =>
                current.map((a) => (a.id === deleting.id ? { ...a, archived: true } : a)),
              );
              setDeleting(null);
              select("unlinked");
              return true;
            }, deleting)
          }
        />
      )}
      {movementDraft && (
        <CashMovementDialog
          initial={movementDraft}
          accounts={
            movementDraft.kind === "transfer" || movementDraft.sourceId !== "unlinked"
              ? moveAccounts
              : [
                  { id: "unlinked", name: "Unlinked Transactions", balance: balance("unlinked") },
                  ...moveAccounts,
                ]
          }
          onSave={(draft) => {
            setMovements((current) => [
              ...current,
              {
                ...draft,
                id: uuidv7(),
                number: current.length + 1,
                amountPaise: paise(draft.amount),
              },
            ]);
            return true;
          }}
          onClose={() => setMovementDraft(null)}
        />
      )}
      {transaction && transaction.movement?.kind !== "transfer" && (
        <CashAdjustmentDetails
          account={label}
          number={transaction.number}
          date={transaction.date}
          amountPaise={transaction.paid || transaction.received}
          reducing={transaction.paid > 0}
          currentBalance={balance(selectedId)}
          entryBalance={transaction.balance}
          remarks={transaction.remarks}
          onClose={() => setTransaction(null)}
        />
      )}
      {transaction?.movement?.kind === "transfer" && (
        <Modal
          title={`${transaction.type} — ${transaction.number}`}
          className="cash-bank-dialog"
          onClose={() => setTransaction(null)}
        >
          <div className="cash-bank-modal-body">
            <dl className="cash-bank-facts">
              {[
                ["Account", label],
                ["Date", transaction.date],
                ["Paid", formatINR(transaction.paid)],
                ["Received", formatINR(transaction.received)],
                ["Balance after entry", formatINR(transaction.balance)],
                ["Remarks", transaction.remarks || "—"],
                ...(transaction.movement?.kind === "transfer"
                  ? [
                      [
                        "From",
                        transaction.movement.sourceId === "cash"
                          ? "Cash"
                          : (accounts.find((a) => a.id === transaction.movement!.sourceId)?.draft
                              .name ?? "Deleted account"),
                      ],
                      [
                        "To",
                        transaction.movement.destinationId === "cash"
                          ? "Cash"
                          : (accounts.find((a) => a.id === transaction.movement!.destinationId)
                              ?.draft.name ?? "Deleted account"),
                      ],
                    ]
                  : []),
              ].map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="cash-bank-hint">
              Recorded preview entries are read-only. Corrections and cancellation need a reviewed
              ledger contract.
            </p>
          </div>
          <footer>
            <button type="button" onClick={() => setTransaction(null)}>
              Close
            </button>
          </footer>
        </Modal>
      )}
    </section>
  );
}
