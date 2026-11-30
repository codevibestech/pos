import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { uuidv7 } from "uuidv7";
import {
  ArrowLeft,
  Download,
  Printer,
  Share2,
  ChevronDown,
  MoreVertical,
  Pencil,
  History,
  Copy,
  Trash2,
} from "lucide-react";
import { calcLine, formatINR, formatQty } from "@pos/domain";
import { formatShopperDeliveryAddress, type OnlineOrder, type StoreSettingsResponse, type VoucherHistoryEntry } from "@pos/contracts";
import type { OnlineOrdersIntegration } from "./integration.ts";
import { Modal } from "../../components/Modal.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { VoucherVersionHistory } from "../../components/VoucherVersionHistory.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { CreateSalesInvoiceView } from "../sales/CreateSalesInvoice.tsx";
import { WorkspaceUIProvider } from "../WorkspaceUI.tsx";
import { useUnconnectedWorkspace } from "../useUnconnectedWorkspace.ts";
import "./online-orders.css";

export function OnlineOrderQuotationView({
  client,
  orderId,
  businessName,
  backHref,
  convertHref,
  conversion = false,
  historyPage = false,
}: {
  client: OnlineOrdersIntegration;
  orderId: string;
  businessName: string;
  backHref: string;
  convertHref: string;
  conversion?: boolean;
  historyPage?: boolean;
}) {
  const [order, setOrder] = useState<OnlineOrder | null>(null),
    [settings, setSettings] = useState<StoreSettingsResponse | null>(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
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
    const read = historyPage
      ? client.history(orderId)
      : client
          .order(orderId)
          .then((result) => ({ ...result, entries: [] as VoucherHistoryEntry[] }));
    void Promise.all([read, client.settings()])
      .then(([result, values]) => {
        if (live) {
          setOrder(result.order);
          setSettings(values);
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
  if (!order)
    return (
      <section className="oo-panel">
        <header className="oo-heading">
          <Link className="oo-button" to={backHref}>
            <ArrowLeft size={16} />
            Back
          </Link>
          <h1>Quotation/Estimate</h1>
        </header>
        <p role={error ? "alert" : "status"}>{error || "Loading quotation…"}</p>
        {error && <button onClick={() => setReload((n) => n + 1)}>Retry</button>}
      </section>
    );
  if (conversion)
    return (
      <WorkspaceUIProvider value={previewWorkspace}>
        <CreateSalesInvoiceView
          key={order.id}
          initialOrder={order}
          backHref={convertHref.replace("/create/", "/view/")}
          businessName={businessName}
          partyScope={"online-order-preview:" + order.id}
          loadParties={async (search) =>
            order.recipient.name.toLowerCase().includes(search.toLowerCase())
              ? [{ id: order.id, name: order.recipient.name, phone: order.phone }]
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
  return (
    <section className="oo-panel oo-quotation-page">
      <header className="oo-heading">
        <Link className="oo-button" to={backHref} aria-label="Back to Online Orders">
          <ArrowLeft size={17} />
        </Link>
        <h1>Quotation/Estimate #{order.number}</h1>
        <span className="oo-status">
          {entries.find((entry) => entry.id === selectedVersion)?.action === "deleted"
            ? "Deleted"
            : "Open"}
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
              <button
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
              </button>
            ))}
          </div>
        </details>
      </header>
      <div className="oo-toolbar oo-quotation-actions">
        <button onClick={() => setAction("Download PDF")}>
          <Download size={15} />
          Download PDF
        </button>
        <button onClick={() => setAction("Print PDF")}>
          <Printer size={15} />
          Print PDF
          <ChevronDown size={14} />
        </button>
        <details className="oo-quotation-share">
          <summary className="oo-button">
            <Share2 size={15} />
            Share
            <ChevronDown size={14} />
          </summary>
          <button
            onClick={() => {
              void navigator.clipboard
                .writeText(window.location.href)
                .then(() => setNotice("Quotation link copied"))
                .catch(() => setNotice("Could not copy the link."));
            }}
          >
            Copy link
          </button>
        </details>
        <Link className="oo-button oo-primary oo-convert" to={convertHref}>
          Convert to Invoice
        </Link>
      </div>
      {notice && <p role="status">{notice}</p>}
      <div className={historyPage ? "oo-quotation-history-layout" : "oo-quotation-content"}>
        <div className="oo-quotation-viewport">
          <article className="oo-quotation-document">
            <p className="oo-document-label">QUOTATION</p>
            <div className="oo-document-identity">
              <section>
                <h2>{businessName}</h2>
                {settings?.values.phone && <p>Mobile {settings.values.phone}</p>}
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
                  <span>—</span>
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
            <table className="oo-document-lines">
              <thead>
                <tr>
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
                </tr>
              </thead>
              <tbody>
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
              </tbody>
            </table>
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
                <h3>Terms &amp; Conditions</h3>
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
      {action === "Delete" && (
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
      {action && action !== "Delete" && (
        <Modal title={action} className="oo-modal" onClose={() => setAction("")}>
          <p>
            {action} is not connected in this UI preview. No quotation or order will be changed.
          </p>
          <button onClick={() => setAction("")}>Close</button>
        </Modal>
      )}
    </section>
  );
}
