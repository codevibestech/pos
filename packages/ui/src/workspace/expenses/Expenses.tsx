import { dateText, workspaceDatePresets, workspaceDateRange } from "../dateRange.ts";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { uuidv7 } from "uuidv7";
import {
  ArrowLeft,
  ArrowDownUp,
  FileText,
  Keyboard,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import {
  EXPENSE_PREVIEW_CATEGORIES,
  type ExpenseDraftPreview,
  type PartiesQuery,
  type PartiesResponse,
  type BankAccount,
  type ExpenseItemPreview,
  type ExpenseSettingsPreview,
} from "@pos/contracts";
import { formatINR, sumPaise } from "@pos/domain";
import { Modal } from "../../components/Modal.tsx";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { ExpenseEditor } from "./ExpenseEditor.tsx";
import {
  ExpenseCategoryEditor,
  ExpenseSettingsDialog,
  ExpenseItemEditor,
} from "./ExpenseDialogs.tsx";
import { expensePaise, expensePreviewTotals } from "./expensePreview.ts";
import "./expenses.css";

type ExpenseRecord = {
  id: string;
  draft: ExpenseDraftPreview;
  categoryName: string;
  totalPaise: number;
  deleted: boolean;
};
type Category = { id: string; name: string; archived: boolean };
export function ExpensesView({
  basePath = "/app/expenses",
  scope = "preview",
  loadParties,
  loadBankAccounts,
}: {
  basePath?: string;
  scope?: string;
  loadParties?: ((query: PartiesQuery) => Promise<PartiesResponse>) | undefined;
  loadBankAccounts?: (() => Promise<BankAccount[]>) | undefined;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const today = dateText(new Date());
  const [records, setRecords] = useState<ExpenseRecord[]>([]);
  const [items, setItems] = useState<ExpenseItemPreview[]>([]);
  const [categories, setCategories] = useState<Category[]>(() =>
    EXPENSE_PREVIEW_CATEGORIES.map((name) => ({ id: uuidv7(), name, archived: false })),
  );
  const [settings, setSettings] = useState<ExpenseSettingsPreview>({
    prefix: "",
    customNumbering: false,
    sequence: "1",
    showImages: false,
  });
  const [period, setPeriod] = useState("Last 365 Days");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"date" | "amount">("date");
  const [ascending, setAscending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryEditor, setCategoryEditor] = useState<Category | "new" | null>(null);
  const [itemEditor, setItemEditor] = useState<ExpenseItemPreview | "new" | null>(null);
  const [deleting, setDeleting] = useState<ExpenseRecord | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [shortcuts, setShortcuts] = useState(false);
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const action = useUIAction();
  const suffix = location.pathname.slice(basePath.length);
  const editing = suffix.startsWith("/edit/");
  const viewing = suffix.startsWith("/view/");
  const id = suffix.split("/")[2];
  const record = records.find((row) => row.id === id && !row.deleted);
  const report =
    suffix === "/reports/transactions"
      ? "transactions"
      : suffix === "/reports/categories"
        ? "categories"
        : null;
  const creating = ["/new", "/create"].includes(suffix);
  const editorVisible = creating || (editing && !!record);
  const initial = useMemo<ExpenseDraftPreview>(
    () =>
      record?.draft ?? {
        withGst: false,
        party: "",
        partyId: null,
        bankAccountId: null,
        bankAccountName: "",
        categoryId: "",
        prefix: settings.customNumbering ? settings.prefix : "",
        sequence: settings.sequence,
        originalNumber: "",
        date: today,
        paymentMode: "",
        note: "",
        amount: "0",
        lines: [],
        charges: [],
        discountType: "amount",
        discount: "0",
      },
    [record, settings.prefix, settings.sequence, settings.customNumbering, today],
  );
  const nameFor = (row: ExpenseRecord) =>
    categories.find((value) => value.id === row.draft.categoryId)?.name ?? row.categoryName;
  const range = workspaceDateRange(period, today, from, to);
  const invalidRange = period === "Custom" && (!from || !to || from > to);
  const visible = records
    .filter(
      (row) =>
        !row.deleted &&
        !invalidRange &&
        row.draft.date >= range.from &&
        row.draft.date <= range.to &&
        (category === "all" || row.draft.categoryId === category) &&
        `${row.draft.prefix}${row.draft.sequence} ${row.draft.party} ${nameFor(row)}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (sort === "date"
          ? a.draft.date.localeCompare(b.draft.date)
          : a.totalPaise === b.totalPaise
            ? 0
            : a.totalPaise > b.totalPaise
              ? 1
              : -1) * (ascending ? 1 : -1),
    );
  const activeCategories = categories.filter((value) => !value.archived);
  const go = (path = "") => void navigate(basePath + path);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === "e" && !editorVisible) {
        event.preventDefault();
        go("/new");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editorVisible, basePath, navigate]);
  const filters = (
    <div className="expense-filters">
      <label className="expense-search">
        <Search size={15} />
        <input
          aria-label="Search expenses"
          placeholder="Search expense, party or category"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <select
        aria-label="Expense date range"
        value={period}
        onChange={(event) => setPeriod(event.target.value)}
      >
        {workspaceDatePresets.map((value) => (
          <option key={value}>{value}</option>
        ))}
      </select>
      {period === "Custom" && (
        <>
          <label>
            From
            <input
              aria-label="Expense range from"
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            To
            <input
              aria-label="Expense range to"
              type="date"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </>
      )}
      {report !== "categories" && (
        <select
          aria-label="Filter expense category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="all">All Expenses Categories</option>
          {categories.map((value) => (
            <option key={value.id} value={value.id}>
              {value.name}
              {value.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
      )}
      {!report && (
        <button type="button" className="expense-primary" onClick={() => go("/new")}>
          <Plus size={14} />
          Create Expense
        </button>
      )}
    </div>
  );
  const transactions = (
    <table>
      <thead>
        <tr>
          {[
            "Date",
            "Expense Number",
            ...(report ? [] : ["Party Name"]),
            "Category",
            ...(report ? ["Payment Mode"] : []),
            "Amount",
            "Actions",
          ].map((label) => (
            <th key={label}>
              {label === "Date" || label === "Amount" ? (
                <button
                  type="button"
                  onClick={() => {
                    const next = label === "Date" ? "date" : "amount";
                    setAscending(sort === next ? !ascending : false);
                    setSort(next);
                  }}
                >
                  {label}
                  <ArrowDownUp size={12} />
                </button>
              ) : (
                label
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {visible.map((row) => (
          <tr
            key={row.id}
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.target === event.currentTarget && event.key === "Enter")
                go("/view/" + row.id);
            }}
            onClick={(event) => {
              if (!(event.target as HTMLElement).closest("button,a,input")) go("/view/" + row.id);
            }}
          >
            <td>{row.draft.date}</td>
            <td>
              <button type="button" className="expense-link" onClick={() => go("/view/" + row.id)}>
                {row.draft.prefix}
                {row.draft.sequence}
              </button>
            </td>
            {!report && <td>{row.draft.party || "—"}</td>}
            <td>{nameFor(row)}</td>
            {report && <td>{row.draft.paymentMode}</td>}
            <td>{formatINR(row.totalPaise)}</td>
            <td>
              <ActionMenu
                label={`Actions for ${row.draft.prefix}${row.draft.sequence}`}
                actions={[
                  { label: "Edit", onClick: () => go("/edit/" + row.id) },
                  { label: "Delete", danger: true, onClick: () => setDeleting(row) },
                ]}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      {editorVisible ? (
        <ExpenseEditor
          key={editing ? record!.id : "new"}
          initial={initial}
          scope={scope}
          loadParties={loadParties}
          loadBankAccounts={loadBankAccounts}
          editing={editing}
          customNumbering={
            editing ? Boolean(record?.draft.prefix) : Boolean(settings.customNumbering)
          }
          categories={activeCategories}
          items={items}
          saveError={saveError}
          onClose={() => {
            setSaveError("");
            go();
          }}
          onSettings={() => setSettingsOpen(true)}
          onCategories={() => setCategoryOpen(true)}
          onItem={(item) => setItemEditor(item ?? "new")}
          onSave={(draft) => {
            const found = categories.find(
              (value) => value.id === draft.categoryId && !value.archived,
            );
            if (!found) {
              setSaveError("Select an active category before saving.");
              return false;
            }
            const value: ExpenseRecord = {
              id: record?.id ?? uuidv7(),
              draft,
              categoryName: found.name,
              totalPaise: expensePreviewTotals(draft).totalPaise,
              deleted: false,
            };
            setRecords((current) =>
              editing
                ? current.map((row) => (row.id === value.id ? value : row))
                : [...current, value],
            );
            setNotice("");
            setSaveError("");
            return true;
          }}
        />
      ) : viewing && record ? (
        <section className="expense-page">
          <header>
            <div className="expense-title">
              <button type="button" aria-label="Back to expenses" onClick={() => go()}>
                <ArrowLeft size={18} />
              </button>
              <h1>
                Expense #{record.draft.prefix}
                {record.draft.sequence}
              </h1>
            </div>
            <div className="expense-actions">
              <button type="button" onClick={() => go("/edit/" + record.id)}>
                Edit
              </button>
              <button
                type="button"
                aria-label="Delete expense"
                title="Delete preview expense"
                onClick={() => setDeleting(record)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </header>
          <div className="expense-body">
            <p className="expense-muted">
              Session preview. This is not a posted accounting document.
            </p>
            <dl className="expense-detail-facts">
              {Object.entries({
                "Party Name": record.draft.party || "—",
                "Place of Supply": "Not connected",
                "Expense Category": nameFor(record),
                "Payment Mode": record.draft.paymentMode || "—",
                "Payment Made From": record.draft.bankAccountName || "—",
                Date: record.draft.date,
                Notes: record.draft.note || "—",
                "Original Invoice Number": record.draft.originalNumber || "—",
              }).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="expense-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Qty</th>
                    <th>Price / Item</th>
                    <th>Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {record.draft.lines.map((line, index) => (
                    <tr key={line.lineId}>
                      <td>{line.name}</td>
                      <td>{line.qty}</td>
                      <td>
                        {formatINR(expensePaise(line.price))} / {line.unit}
                      </td>
                      <td>
                        {formatINR(expensePreviewTotals(record.draft).lines[index]!.totalPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!record.draft.lines.length && <p className="expense-empty">Amount-only expense</p>}
            </div>
            <div className="expense-totals">
              <span>
                Total Discount
                <strong>
                  {formatINR(expensePreviewTotals(record.draft).pricing?.invoiceDiscountPaise ?? 0)}
                </strong>
              </span>
              <span>
                Total Expense Amount<strong>{formatINR(record.totalPaise)}</strong>
              </span>
            </div>
          </div>
        </section>
      ) : editing || viewing ? (
        <section className="expense-page">
          <header>
            <h1>Expense unavailable</h1>
          </header>
          <div className="expense-body">
            <p>Preview records reset when this module is unmounted or reloaded.</p>
            <button type="button" onClick={() => go()}>
              Back to Expenses
            </button>
          </div>
        </section>
      ) : (
        <section className="expense-page">
          <header>
            <div className="expense-title">
              {report && (
                <button type="button" aria-label="Back to expenses" onClick={() => go()}>
                  <ArrowLeft size={18} />
                </button>
              )}
              <h1>
                {report === "transactions"
                  ? "Expense Transaction Report"
                  : report === "categories"
                    ? "Expense Category Report"
                    : "Expenses"}
              </h1>
              <span>Session preview</span>
            </div>
            <div className="expense-actions">
              {!report && (
                <>
                  <ActionMenu
                    label="Expense Reports"
                    triggerClassName="expense-reports-button"
                    trigger={
                      <>
                        <FileText size={15} />
                        Reports
                      </>
                    }
                    actions={[
                      { label: "Expense Transactions", onClick: () => go("/reports/transactions") },
                      { label: "Expense Category", onClick: () => go("/reports/categories") },
                    ]}
                  />
                  <button
                    type="button"
                    aria-label="Quick Expense Settings"
                    title="Quick Expense Settings"
                    onClick={() => setSettingsOpen(true)}
                  >
                    <Settings size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="Expense keyboard shortcuts"
                    title="Keyboard shortcuts"
                    onClick={() => setShortcuts(true)}
                  >
                    <Keyboard size={16} />
                  </button>
                </>
              )}
            </div>
          </header>
          <div className="expense-body">
            {filters}
            {notice && (
              <p role="status" className="expense-muted">
                {notice}
              </p>
            )}
            {invalidRange && (
              <p role="alert" className="expense-error">
                Select a valid date range.
              </p>
            )}
            <div
              className="expense-table-wrap"
              role="region"
              aria-label={report ? "Expense report" : "Expenses table"}
              tabIndex={0}
            >
              {report === "categories" ? (
                <table>
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Total Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories
                      .filter((value) => visible.some((row) => row.draft.categoryId === value.id))
                      .map((value) => (
                        <tr key={value.id}>
                          <td>{value.name}</td>
                          <td>
                            {formatINR(
                              sumPaise(
                                visible
                                  .filter((row) => row.draft.categoryId === value.id)
                                  .map((row) => row.totalPaise),
                              ),
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              ) : (
                transactions
              )}
              {!visible.length && (
                <div className="expense-empty">
                  <FileText size={28} />
                  <h2>
                    {report
                      ? "No transactions available to generate report"
                      : records.some((row) => !row.deleted)
                        ? "No expenses match these filters"
                        : "Record your first expense"}
                  </h2>
                  <p>
                    {report
                      ? "Change the date range or category to see preview transactions."
                      : "Create an expense, choose a category and payment mode, and add items or an amount."}
                  </p>
                  {!report && (
                    <button type="button" className="expense-primary" onClick={() => go("/new")}>
                      Create Expense
                    </button>
                  )}
                </div>
              )}
            </div>
            <footer className="expense-list-footer">
              <span>{visible.length} preview expenses</span>
              <strong>Total: {formatINR(sumPaise(visible.map((row) => row.totalPaise)))}</strong>
            </footer>
          </div>
        </section>
      )}
      {settingsOpen && (
        <ExpenseSettingsDialog
          initial={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={(value) => {
            setSettings(value);
            setNotice("Settings saved for new preview drafts.");
            return true;
          }}
        />
      )}
      {categoryOpen && (
        <Modal
          title="Add/Manage Category"
          className="expense-dialog"
          onClose={() => setCategoryOpen(false)}
        >
          <div className="expense-modal-body">
            <button type="button" className="expense-link" onClick={() => setCategoryEditor("new")}>
              + New Expense Category
            </button>
            <ul className="expense-category-list">
              {activeCategories.map((value) => (
                <li key={value.id}>
                  <span>{value.name}</span>
                  <button type="button" onClick={() => setCategoryEditor(value)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    title={`Archive ${value.name}`}
                    aria-label={`Archive ${value.name}`}
                    onClick={() => setDeletingCategory(value)}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <footer>
            <button type="button" onClick={() => setCategoryOpen(false)}>
              Close
            </button>
          </footer>
        </Modal>
      )}
      {categoryEditor && (
        <ExpenseCategoryEditor
          initial={categoryEditor === "new" ? "" : categoryEditor.name}
          onClose={() => setCategoryEditor(null)}
          onSave={(name) => {
            const id = categoryEditor === "new" ? uuidv7() : categoryEditor.id;
            setCategories((current) =>
              categoryEditor === "new"
                ? [...current, { id, name, archived: false }]
                : current.map((value) => (value.id === id ? { ...value, name } : value)),
            );
            return true;
          }}
        />
      )}
      {itemEditor && (
        <ExpenseItemEditor
          {...(itemEditor === "new" ? {} : { initial: itemEditor })}
          onClose={() => setItemEditor(null)}
          onSave={(item) => {
            setItems((current) =>
              current.some((value) => value.id === item.id)
                ? current.map((value) => (value.id === item.id ? item : value))
                : [...current, item],
            );
            return true;
          }}
        />
      )}
      {deleting && (
        <ConfirmationDialog
          title="Delete preview expense?"
          description="This hides the expense from this session. No reference expense, bank transaction or posted accounting entry is changed."
          confirmLabel="Delete Preview"
          pending={action.pending}
          onClose={() => {
            if (!action.pending) setDeleting(null);
          }}
          onConfirm={() => {
            void action.run(() => {
              setRecords((current) =>
                current.map((row) => (row.id === deleting.id ? { ...row, deleted: true } : row)),
              );
              setDeleting(null);
              if (viewing) go();
              return true;
            }, deleting);
          }}
        />
      )}
      {deletingCategory && (
        <ConfirmationDialog
          title="Archive preview category?"
          description="Existing expense snapshots are retained. The category will no longer be available for new preview expenses."
          confirmLabel="Archive"
          pending={action.pending}
          onClose={() => {
            if (!action.pending) setDeletingCategory(null);
          }}
          onConfirm={() => {
            void action.run(() => {
              setCategories((current) =>
                current.map((value) =>
                  value.id === deletingCategory.id ? { ...value, archived: true } : value,
                ),
              );
              setDeletingCategory(null);
              return true;
            }, deletingCategory);
          }}
        />
      )}
      {shortcuts && (
        <Modal
          title="Expense keyboard shortcuts"
          className="expense-dialog"
          onClose={() => setShortcuts(false)}
        >
          <div className="expense-modal-body">
            <p>
              <kbd>Alt + E</kbd> Create Expense
            </p>
            <p>
              Use Tab to move between fields and Escape to close a dialog. Save Preview validates
              the draft before saving locally.
            </p>
          </div>
          <footer>
            <button type="button" onClick={() => setShortcuts(false)}>
              Close
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}
