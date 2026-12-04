import { Button } from "../../components/Button.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { uuidv7 } from "uuidv7";
import { Download, Printer, Share2, ChevronDown, MoreVertical, Pencil, History, Copy, Trash2 } from "lucide-react";
import { calcLine, formatINR, formatQty } from "@pos/domain";
import {
  formatShopperDeliveryAddress,
  normalizeLoginPhone,
  onlineOrderCancelSchema,
  onlineOrderSchema,
  type OnlineOrderViewModel,
  type StoreSettingsResponse,
  type VoucherHistoryEntry,
} from "@pos/contracts";
import type { OnlineOrdersIntegration } from "./integration.ts";
import { Modal } from "../../components/Modal.tsx";
import { ContentSkeleton } from "../../components/AsyncState.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { VoucherVersionHistory } from "../../components/VoucherVersionHistory.tsx";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { CreateSalesInvoiceView } from "../sales/CreateSalesInvoice.tsx";
import { WorkspaceUIProvider } from "../WorkspaceUI.tsx";
import { useUnconnectedWorkspace } from "../useUnconnectedWorkspace.ts";
import "./online-orders.css";
import { FormTextarea } from "../../components/FormControls.tsx";

export function OnlineOrderQuotationView({
  client,
  canWrite = true,
  orderId,
  businessName,
  businessPhone,
  backHref,
  convertHref,
  conversion = false,
  historyPage = false,
}: {
  client: OnlineOrdersIntegration;
  canWrite?: boolean;
  orderId: string;
  businessName: string;
  businessPhone?: string | null | undefined;
  backHref: string;
  convertHref: string;
  conversion?: boolean;
  historyPage?: boolean;
}) {
  const [order, setOrder] = useState<OnlineOrderViewModel | null>(null),
    [settings, setSettings] = useState<StoreSettingsResponse | null>(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
    [settingsError, setSettingsError] = useState(""),
    [notice, setNotice] = useState(""),
    [action, setAction] = useState("");
  const navigate = useNavigate(),
    deletion = useUIAction();
  const deleteIntent = useMemo(() => ({ id: orderId, mutationId: uuidv7() }), [orderId]);
  const [entries, setEntries] = useState<VoucherHistoryEntry[]>([]),
    [selectedVersion, setSelectedVersion] = useState<string>();
  const historyHref = convertHref.replace("/create/", "/history/");
  const previewWorkspace = useUnconnectedWorkspace();
  useEffect(() => {
    let live = true;
    setOrder(null);
    setError("");
    const read =
      historyPage && client.mode !== "live"
        ? client.history(orderId)
        : client
            .order(orderId)
            .then((result) => ({ ...result, entries: [] as VoucherHistoryEntry[] }));
    void client
      .settings()
      .then((value) => {
        if (live) setSettings(value);
      })
      .catch((e) => {
        if (live) setSettingsError(e.message);
      });
    void read
      .then((result) => {
        if (live) {
          setOrder(result.order);
          setEntries(result.entries);
          setSelectedVersion(result.entries[result.entries.length - 1]?.id);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [client, orderId, reload, historyPage]);
  if (!order || !order.quote || !order.recipient)
    return (
      <section className="oo-panel">
        <WorkspaceHeader
          className="oo-heading"
          title="Quotation/Estimate"
          leading={<WorkspaceBackButton className="oo-button" label="Back" iconSize={16} to={backHref}>
            Back
          </WorkspaceBackButton>}
        />
        {error ? <p role="alert">{error}</p> : <ContentSkeleton label="Loading quotation" />}
        {error && <Button onClick={() => setReload((n) => n + 1)}>Retry</Button>}
      </section>
    );
  if (conversion)
    return (
      <WorkspaceUIProvider value={previewWorkspace}>
        <CreateSalesInvoiceView
          key={order.id}
          initialOrder={onlineOrderSchema.parse(order)}
          backHref={convertHref.replace("/create/", "/view/")}
          businessName={businessName}
          partyScope={"online-order-preview:" + order.id}
          loadParties={async (search) =>
            order.recipient!.name.toLowerCase().includes(search.toLowerCase())
              ? [{ id: order.id, name: order.recipient!.name, phone: order.phone }]
              : []
          }
          loadParty={async () => {
            throw new Error("Party master integration is not connected in this preview.");
          }}
          loadBankAccounts={async () => []}
          loadItems={async () => ({ items: [], categories: [] })}
          loadGodowns={async () => []}
          showPurchasePrice={false}
        />
      </WorkspaceUIProvider>
    );
  const date = new Date(order.createdAt).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" });
  const documentPhone = businessPhone === undefined
    ? settings?.values.phone
    : businessPhone && normalizeLoginPhone(businessPhone);
  return (
    <section className="oo-panel oo-quotation-page">
      <WorkspaceHeader
        className="oo-heading"
        title={<>Quotation/Estimate #{order.number}</>}
        leading={<WorkspaceBackButton className="oo-button" label="Back to Online Orders" iconSize={17} to={backHref} />}
        actions={<>
          <span className="oo-status">
            {entries.find((entry) => entry.id === selectedVersion)?.action === "deleted"
              ? "Deleted"
              : order.status}
          </span>
          <details className="oo-quotation-menu">
            <summary aria-label="More quotation actions" title="More actions">
              <MoreVertical size={18} />
            </summary>
            <div>
              {[
                { label: "Edit", icon: Pencil },
                { label: "Edit History", icon: History },
                { label: "Duplicate", icon: Copy },
                { label: "Delete", icon: Trash2 },
              ].map(({ label, icon: Icon }) => (
                <Button
                  key={label}
                  className={label === "Delete" ? "oo-error" : undefined}
                  onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    if (label === "Edit History") {
                      void navigate(historyHref);
                    } else setAction(label);
                  }}
                >
                  <Icon size={15} />
                  {label}
                </Button>
              ))}
            </div>
          </details>
        </>}
      />
      <div className="oo-toolbar oo-quotation-actions">
        <Button onClick={() => setAction("Download PDF")}>
          <Download size={15} />
          Download PDF
        </Button>
        <Button onClick={() => setAction("Print PDF")}>
          <Printer size={15} />
          Print PDF
          <ChevronDown size={14} />
        </Button>
        <details className="oo-quotation-share">
          <summary className="oo-button">
            <Share2 size={15} />
            Share
            <ChevronDown size={14} />
          </summary>
          <Button
            onClick={() => {
              void navigator.clipboard
                .writeText(window.location.href)
                .then(() =>
                  setNotice(
                    client.mode === "live"
                      ? "Merchant link copied. The recipient needs authorized business access."
                      : "Quotation link copied",
                  ),
                )
                .catch(() => setNotice("Could not copy the link."));
            }}
          >
            Copy link
          </Button>
        </details>
        <Link
          title={!canWrite ? "Only the current owner can convert orders" : undefined}
          aria-disabled={!canWrite || order.status !== "open"}
          onClick={(e) => {
            if (!canWrite || order.status !== "open") e.preventDefault();
          }}
          className="oo-button oo-primary oo-convert"
          to={convertHref}
        >
          Convert to Invoice
        </Link>
      </div>
      {client.mode === "live" && (
        <div className="oo-toolbar">
          <p>
            {order.payment === "upi" ? "UPI selected" : "Cash on Delivery"} · Payment receipt is
            recorded separately.
          </p>
          {order.invoiceId && (
            <Link
              className="oo-button"
              to={"/app/home/vouchers/sales_invoice/view/" + order.invoiceId}
            >
              View linked invoice
            </Link>
          )}
          {client.cancel && order.status === "open" && (
            <Button
              disabled={!canWrite}
              title={!canWrite ? "Only the current owner can cancel orders" : undefined}
              onClick={() => setAction("Cancel order")}
            >
              Cancel order
            </Button>
          )}
        </div>
      )}
      {settingsError && (
        <p role="alert">Store display settings could not be loaded. {settingsError}</p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className={historyPage ? "oo-quotation-history-layout" : "oo-quotation-content"}>
        <div className="oo-quotation-viewport">
          <article className="oo-quotation-document">
            <p className="oo-document-label">QUOTATION</p>
            <div className="oo-document-identity">
              <section>
                <h2>{businessName}</h2>
                {documentPhone && <p>Mobile {documentPhone}</p>}
              </section>
              <section className="oo-document-meta">
                <div>
                  <strong>Quotation No.</strong>
                  <span>{order.number}</span>
                </div>
                <div>
                  <strong>Quotation Date</strong>
                  <span>{date}</span>
                </div>
                <div>
                  <strong>Expiry Date</strong>
                  <span>{order.expiresOn ?? "—"}</span>
                </div>
              </section>
              <section>
                <small>BILL TO</small>
                <h3>{order.recipient.name}</h3>
                <p>Address: {formatShopperDeliveryAddress(order.recipient)}</p>
                <p>Mobile: {order.phone}</p>
              </section>
              <section>
                <small>SHIP TO</small>
                <p>{formatShopperDeliveryAddress(order.recipient)}</p>
              </section>
            </div>
            <WorkspaceTable
              embedded
              tableClassName="oo-document-lines"
              header={<tr>
                {[
                  "No.",
                  "Items",
                  "HSN",
                  "Quantity",
                  "PRICE/ITEM (₹)",
                  "Discount",
                  "Total",
                  "Batch no.",
                  "Exp. date",
                  "Mfg date",
                ].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>}
            >
              {order.quote.lines.map((line, index) => (
                <tr key={line.itemId}>
                  <td>{index + 1}</td>
                  <td>{line.name}</td>
                  <td>—</td>
                  <td>
                    {formatQty(line.qtyMilli)} {line.unit}
                  </td>
                  <td>
                    {formatINR(
                      calcLine(
                        {
                          qtyMilli: 1000,
                          ratePaise: line.ratePaise,
                          gstRateBp: line.gstRateBp,
                          cessRateBp: line.cessRateBp,
                          rateIsInclusive: line.rateIsInclusive,
                        },
                        "inter",
                      ).taxablePaise,
                    )}
                  </td>
                  <td>0</td>
                  <td>{formatINR(line.taxablePaise)}</td>
                  <td>—</td>
                  <td>—</td>
                  <td>—</td>
                </tr>
              ))}
              <tr className="oo-document-spacer" aria-hidden="true">
                <td colSpan={10} />
              </tr>
            </WorkspaceTable>
            <div className="oo-document-totals">
              <p>
                Taxable amount <span>{formatINR(order.quote.taxablePaise)}</span>
              </p>
              <p>
                GST / cess <span>{formatINR(order.quote.taxPaise)}</span>
              </p>
              <p>
                Delivery charges <span>{formatINR(order.quote.deliveryPaise)}</span>
              </p>
              <p>
                <strong>Total</strong>
                <strong>{formatINR(order.quote.totalPaise)}</strong>
              </p>
            </div>
            {settings?.values.policy && (
              <section className="oo-document-policy">
                <h3>{client.mode === "live" ? "Current store policy" : "Terms & Conditions"}</h3>
                <p>{settings.values.policy}</p>
              </section>
            )}
          </article>
        </div>
        {historyPage && (
          <VoucherVersionHistory
            entries={entries}
            {...(selectedVersion === undefined ? {} : { selectedId: selectedVersion })}
            onSelect={setSelectedVersion}
          />
        )}
      </div>
      {historyPage && client.mode === "live" && (
        <p role="status">Quotation history is not available yet.</p>
      )}
      {action === "Delete" && client.mode !== "live" && (
        <ConfirmationDialog
          title="Delete quotation?"
          description={`Quotation #${order.number} will be removed from the Online Orders list.`}
          icon={<Trash2 size={36} />}
          confirmLabel="Delete"
          pending={deletion.pending}
          onClose={() => {
            if (!deletion.pending) setAction("");
          }}
          onConfirm={() => {
            void deletion.run(async () => {
              await client.deleteOrder(deleteIntent);
              setAction("");
              void navigate(backHref, { replace: true });
            }, deleteIntent);
          }}
        />
      )}
      {action === "Cancel order" && (
        <CancelOnlineOrder
          key={order.id + ":" + order.version}
          order={order}
          client={client}
          onClose={() => setAction("")}
          onSaved={() => {
            setAction("");
            setReload((n) => n + 1);
          }}
        />
      )}
      {action && action !== "Cancel order" && (action !== "Delete" || client.mode === "live") && (
        <Modal title={action} className="oo-modal" onClose={() => setAction("")}>
          <p>{action} is not available yet. Your quotation and order will remain unchanged.</p>
          <Button onClick={() => setAction("")}>Close</Button>
        </Modal>
      )}
    </section>
  );
}

function CancelOnlineOrder({
  order,
  client,
  onClose,
  onSaved,
}: {
  order: OnlineOrderViewModel;
  client: OnlineOrdersIntegration;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState({ reason: "" }),
    [error, setError] = useState("");
  const validation = useFormValidation(
    onlineOrderCancelSchema.omit({ baseVersion: true, mutationId: true }),
    draft,
  );
  const action = useUIAction();
  const revision = useMemo(() => ({ mutationId: uuidv7() }), [draft]);
  const save = () => {
    const value = validation.validate();
    if (!value) {
      requestAnimationFrame(() => document.getElementById("online-cancel-reason")?.focus());
      return Promise.resolve(false);
    }
    return action.run(async () => {
      try {
        await client.cancel!(order.id, order.version!, value.reason, revision.mutationId);
        onSaved();
        return true;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not cancel order.");
        return false;
      }
    }, revision);
  };
  const close = useUnsavedClose({
    dirty: !!draft.reason,
    onSave: save,
    onClose,
    savingDisabled: action.pending,
  });
  return (
    <Modal
      title="Cancel order"
      className="oo-modal"
      onClose={() => {
        if (!action.pending) close.requestClose();
      }}
    >
      <WorkspaceForm
        noValidate
        onSubmit={() => {
          void save();
        }}
      >
        <p>
          Cancel quotation #{order.number}? It remains in history as cancelled. No invoice or
          payment is created.
        </p>
        <label>
          Reason
          <FormTextarea
            id="online-cancel-reason"
            name="reason"
            autoFocus
            required
            maxLength={500}
            disabled={action.pending}
            value={draft.reason}
            aria-invalid={!!validation.errors.reason}
            onChange={(e) => setDraft({ reason: e.target.value })}
          />
        </label>
        {validation.errors.reason && (
          <p className="oo-error" role="alert">
            {validation.errors.reason}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <footer className="oo-toolbar">
          <Button type="button" disabled={action.pending} onClick={close.requestClose}>
            Back
          </Button>
          <Button type="submit" disabled={action.pending} className="oo-primary">
            Confirm cancellation
          </Button>
        </footer>
      </WorkspaceForm>
      {close.confirmation}
    </Modal>
  );
}
