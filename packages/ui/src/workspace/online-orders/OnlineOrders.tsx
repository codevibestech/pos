import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { uuidv7 } from "uuidv7";
import { Store, Share2, FileCheck2 } from "lucide-react";
import {
  ONLINE_ORDERS_PATH,
  storeSettingsFormSchema,
  normalizeLoginPhone,
  isPhoneInputEdit,
  formatShopperDeliveryAddress,
  type StoreSettingsResponse,
  type StoreSettingsValues,
  type OnlineOrder,
} from "@pos/contracts";
import type { OnlineOrdersIntegration } from "./integration.ts";
export type { OnlineOrdersIntegration } from "./integration.ts";
import { formatINR, formatScaledInteger, parseScaledDecimal } from "@pos/domain";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { UnsavedNavigation } from "../../components/UnsavedNavigation.tsx";
import { Modal } from "../../components/Modal.tsx";
import "./online-orders.css";

export function OrderDetails({ order }: { order: OnlineOrder }) {
  return (
    <div className="oo-details">
      <h3>
        Order #{order.number} <span className="oo-status">Open</span>
      </h3>
      <p>
        {order.recipient.name} · {order.phone}
      </p>
      <p>{formatShopperDeliveryAddress(order.recipient)}</p>
      <p>Cash on Delivery · Unpaid</p>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Quantity</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.quote.lines.map((line) => (
            <tr key={line.itemId}>
              <td>{line.name}</td>
              <td>
                {formatScaledInteger(line.qtyMilli, 3)} {line.unit}
              </td>
              <td>{formatINR(line.totalPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Items before tax: {formatINR(order.quote.taxablePaise)}</p>
      <p>GST / cess: {formatINR(order.quote.taxPaise)}</p>
      <p>Delivery: {formatINR(order.quote.deliveryPaise)}</p>
      <strong>Total {formatINR(order.quote.totalPaise)}</strong>
    </div>
  );
}
export function OnlineOrdersView({
  client,
  canWrite,
  settingsPage = false,
  basePath = ONLINE_ORDERS_PATH,
  onOpenOrder,
}: {
  client: OnlineOrdersIntegration;
  canWrite: boolean;
  settingsPage?: boolean;
  basePath?: string;
  onOpenOrder?: (order: OnlineOrder) => void;
}) {
  const [settings, setSettings] = useState<StoreSettingsResponse | null>(null);
  const [orders, setOrders] = useState<OnlineOrder[]>([]),
    [total, setTotal] = useState(0);
  const [query, setQuery] = useState({
    search: "",
    startDate: "",
    endDate: "",
    page: 1,
    sort: "desc" as "asc" | "desc",
  });
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<OnlineOrder | null>(null),
    [notice, setNotice] = useState("");
  const [creationOpen, setCreationOpen] = useState(false);
  const createAction = useUIAction();
  useEffect(() => {
    const refresh = () => setReload((n) => n + 1);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([
      client.settings(),
      client.orders({
        search: query.search || undefined,
        startDate: query.startDate || undefined,
        endDate: query.endDate || undefined,
        page: query.page,
        sort: query.sort,
      }),
    ])
      .then(([s, result]) => {
        if (active) {
          setSettings(s);
          setOrders(result.orders);
          setTotal(result.total);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client, query, reload]);
  if (settingsPage && settings)
    return (
      <StoreSettingsEditor
        initial={settings}
        client={client}
        canWrite={canWrite}
        basePath={basePath}
      />
    );
  if (settingsPage)
    return (
      <section className="oo-panel">
        <h1>Online Store Settings</h1>
        <p role={error ? "alert" : "status"}>{error || "Loading store settings…"}</p>
        {error && <button onClick={() => setReload((n) => n + 1)}>Retry</button>}
      </section>
    );
  const href = settings ? "/store/" + settings.values.slug + "?src=mbb" : "";
  return (
    <section className="oo-panel">
      <header className="oo-heading">
        <h1>Online Orders</h1>
      </header>
      <div className="oo-card">
        {settings?.version === 0 ? <>
          <h2>Increase your sales, get <span>Online Orders</span> with a single click</h2>
          <button className="oo-primary" disabled={!canWrite} onClick={() => setCreationOpen(true)}>Create Online Store</button>
        </> : <h2>
          Your <span>Online Store</span>
        </h2>}
        {settings && settings.version > 0 && (
          <div className="oo-toolbar">
            <input
              aria-label="Store URL"
              readOnly
              value={new URL(href, window.location.origin).href}
            />
            <button
              onClick={() => {
                void navigator.clipboard
                  .writeText(new URL(href, window.location.origin).href)
                  .then(() => setNotice("Store link copied"))
                  .catch(() => setNotice("Could not copy. Select and copy the store link."));
              }}
            >
              Copy link
            </button>
            <a
              className="oo-button oo-primary"
              target="_blank"
              rel="noopener noreferrer"
              href={href}
            >
              View
            </a>
            <Link className="oo-button" to={basePath + "/general-settings"}>
              Store Settings
            </Link>
          </div>
        )}
        {settings && settings.version > 0 && !settings.values.enabled && (
          <p>Store is disabled. Enable it in Store Settings to let customers browse and order.</p>
        )}
        <p role="status">{notice}</p>
      </div>
      <div className="oo-toolbar oo-filters">
        <label>
          Search
          <input
            type="search"
            placeholder="Party name or order number"
            value={query.search}
            onChange={(e) => setQuery({ ...query, page: 1, search: e.target.value })}
          />
        </label>
        <label>
          From
          <input
            type="date"
            value={query.startDate}
            onChange={(e) => setQuery({ ...query, page: 1, startDate: e.target.value })}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={query.endDate}
            onChange={(e) => setQuery({ ...query, page: 1, endDate: e.target.value })}
          />
        </label>
        <button onClick={() => setReload((n) => n + 1)}>Refresh</button>
      </div>
      {error && (
        <p role="alert" className="oo-error">
          {error} <button onClick={() => setReload((n) => n + 1)}>Retry</button>
        </p>
      )}
      <div className="oo-table" aria-busy={loading}>
        <table>
          <thead>
            <tr>
              <th>
                <button
                  onClick={() =>
                    setQuery({ ...query, sort: query.sort === "desc" ? "asc" : "desc" })
                  }
                >
                  Date {query.sort === "desc" ? "↓" : "↑"}
                </button>
              </th>
              <th>Quotation Number</th>
              <th>Party Name</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Mode of Payment</th>
            </tr>
          </thead>
          <tbody>
            {!loading && !error && !orders.length && (
              <tr>
                <td colSpan={6}>No online orders found.</td>
              </tr>
            )}
            {loading ? (
              <tr>
                <td colSpan={6}>Loading orders…</td>
              </tr>
            ) : (
              !error &&
              orders.map((order) => (
                <tr
                  key={order.id}
                  onClick={(event) => {
                    if (!(event.target as HTMLElement).closest("button,a"))
                      (onOpenOrder ?? setSelected)(order);
                  }}
                  style={{ cursor: "pointer" }}
                >
                  <td>
                    {new Date(order.createdAt).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </td>
                  <td>
                    <button className="oo-link" onClick={() => (onOpenOrder ?? setSelected)(order)}>
                      {order.number}
                    </button>
                  </td>
                  <td>{order.recipient.name}</td>
                  <td>{formatINR(order.quote.totalPaise)}</td>
                  <td>
                    <span className="oo-status">Open</span>
                  </td>
                  <td>Cash on Delivery</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="oo-toolbar">
        <button
          disabled={query.page === 1 || loading}
          onClick={() => setQuery({ ...query, page: query.page - 1 })}
        >
          Previous
        </button>
        <span>
          Page {query.page} · {total} orders
        </span>
        <button
          disabled={query.page * 25 >= total || loading}
          onClick={() => setQuery({ ...query, page: query.page + 1 })}
        >
          Next
        </button>
      </div>
      {creationOpen && settings?.version === 0 && (
        <Modal title="How Online Store Works?" className="oo-modal oo-create-store-modal" onClose={() => { if (!createAction.pending) setCreationOpen(false); }}>
          <div className="oo-create-store-steps">
            <article><h3>Create your online store</h3><div className="oo-create-store-art"><Store aria-hidden="true" /></div><p>Items marked Show in Online Store in your inventory are shown in your online store.</p></article>
            <article><h3>Share store link</h3><div className="oo-create-store-art"><Share2 aria-hidden="true" /></div><p>Share your Online Store link with your customers so they can place an order.</p></article>
            <article><h3>Get online orders</h3><div className="oo-create-store-art"><FileCheck2 aria-hidden="true" /></div><p>Orders appear as quotations in Online Orders.</p></article>
          </div>
          <footer className="oo-create-store-footer">
            <button className="oo-primary" disabled={!canWrite || createAction.pending} onClick={() => {
              void createAction.run(async () => {
                const result = await client.saveSettings({ mutationId: uuidv7(), baseVersion: 0, values: { ...settings.values, enabled: true } });
                setSettings(result);
                setCreationOpen(false);
              }, settings);
            }}>{createAction.pending ? "Creating…" : "Create Store"}</button>
          </footer>
        </Modal>
      )}
      {selected && (
        <Modal title="Order details" onClose={() => setSelected(null)} className="oo-modal">
          <OrderDetails order={selected} />
        </Modal>
      )}
    </section>
  );
}

function StoreSettingsEditor({
  initial,
  client,
  canWrite,
  basePath,
}: {
  initial: StoreSettingsResponse;
  client: OnlineOrdersIntegration;
  canWrite: boolean;
  basePath: string;
}) {
  const navigate = useNavigate(),
    action = useUIAction();
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState(initial.values),
    [tab, setTab] = useState(0);
  const [message, setMessage] = useState("");
  const revision = useMemo(() => ({ mutationId: uuidv7() }), [draft]);
  const validation = useFormValidation(storeSettingsFormSchema, {
    ...draft,
    phone: draft.phone ? normalizeLoginPhone(draft.phone) : null,
  });
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.values);
  const save = () =>
    action.run(async () => {
      const values = validation.validate();
      if (!values) {
        setMessage("Check the highlighted fields in all settings tabs.");
        const key = validation.firstError;
        setTab(
          ["minimumOrderPaise", "deliveryChargePaise", "freeDeliveryMinimumPaise"].includes(
            key ?? "",
          )
            ? 1
            : 0,
        );
        requestAnimationFrame(() => document.getElementById("store-setting-" + key)?.focus());
        return false;
      }
      const result = await client.saveSettings({ ...revision, baseVersion: saved.version, values });
      setSaved(result);
      setDraft(result.values);
      setMessage("Store settings saved");
      return true;
    }, revision);
  const close = useUnsavedClose({
    dirty,
    onClose: () => {
      void navigate(basePath);
    },
    onSave: save,
    savingDisabled: !canWrite || action.pending,
  });
  const update = <K extends keyof StoreSettingsValues>(key: K, value: StoreSettingsValues[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const toggle = (key: keyof StoreSettingsValues, label: string, hint?: string) => (
    <label className="oo-toggle">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input
        role="switch"
        type="checkbox"
        checked={Boolean(draft[key])}
        onChange={(e) => update(key, e.target.checked as never)}
      />
    </label>
  );
  const field = (key: "slug" | "phone" | "tagline" | "policy", label: string) => (
    <label>
      {label}
      {key === "policy" ? (
        <textarea value={draft[key]} onChange={(e) => update(key, e.target.value)} />
      ) : (
        <input
          value={draft[key] ?? ""}
          id={"store-setting-" + key}
          aria-invalid={!!validation.errors[key]}
          onChange={(e) => {
            if (key !== "phone" || isPhoneInputEdit(e.target.value))
              update(key, key === "phone" ? e.target.value || null : e.target.value);
          }}
        />
      )}
      <small className="oo-error">{validation.errors[key]}</small>
    </label>
  );
  const amount = (
    key: "minimumOrderPaise" | "deliveryChargePaise" | "freeDeliveryMinimumPaise",
    label: string,
  ) => (
    <label>
      {label}
      <MoneyField
        id={"store-setting-" + key}
        invalid={!!validation.errors[key]}
        value={draft[key]}
        onChange={(value) => update(key, value)}
      />
      <small className="oo-error">{validation.errors[key]}</small>
    </label>
  );
  return (
    <section className="oo-panel">
      <UnsavedNavigation
        dirty={dirty}
        onSave={save}
        onDiscard={() => setDraft(saved.values)}
        savingDisabled={action.pending || !canWrite}
      />
      <header className="oo-toolbar oo-heading">
        <button onClick={close.requestClose}>Back</button>
        <h1>Online Store Settings</h1>
        <a
          className="oo-button"
          target="_blank"
          rel="noopener noreferrer"
          href={"/store/" + saved.values.slug}
        >
          View Online Store
        </a>
        <button
          className="oo-primary"
          disabled={!canWrite || !dirty || action.pending}
          onClick={() => {
            void save();
          }}
        >
          Save
        </button>
      </header>
      <div className="oo-settings">
        <nav>
          {["General Store Details", "Price Settings", "Item Stock Settings"].map(
            (label, index) => (
              <button
                key={label}
                aria-current={tab === index ? "page" : undefined}
                onClick={() => setTab(index)}
              >
                {label}
              </button>
            ),
          )}
        </nav>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={!canWrite || action.pending}>
            <div hidden={tab !== 0}>
              <div className="oo-card">{toggle("enabled", "Enable Online Store")}</div>
              <div className="oo-card">
                <h2>Your Store Link (URL)</h2>
                <p>
                  Choose a unique store URL using lowercase letters, numbers, hyphens or
                  underscores.
                </p>
                {field("slug", "Store URL keyword")}
                <p>/store/{draft.slug}</p>
              </div>
              <div className="oo-card">
                <h2>Business Details</h2>
                {field("phone", "Company phone number (country code required)")}
                {toggle("hidePhone", "Remove Phone Number from Online Store")}
                {field("tagline", "Business Tagline")}
                {field("policy", "Order Online Policy")}
              </div>
              <div className="oo-card">
                <h2>Payment Options</h2>
                {toggle(
                  "cashOnDelivery",
                  "Cash on Delivery",
                  "Customers pay when their order is delivered.",
                )}
                {toggle(
                  "upiEnabled",
                  "UPI Payments",
                  "Preview setting only. No real payment is collected.",
                )}
              </div>
              <div className="oo-card">
                {toggle("branding", "Enable POS Branding on Online Store")}
              </div>
            </div>
            <div hidden={tab !== 1}>
              <div className="oo-card">
                <h2>Show or Hide from Online Store</h2>
                {toggle(
                  "showMrp",
                  "Enable MRP",
                  "Shown as original price alongside selling price.",
                )}
                {toggle(
                  "showWholesale",
                  "Enable Wholesale Pricing",
                  "Show sample wholesale prices in this preview.",
                )}
              </div>
              <div className="oo-card">
                <h2>Minimum Order Value</h2>
                {amount("minimumOrderPaise", "Minimum order amount (₹)")}
                <p>Minimum applies to item total including tax, before delivery.</p>
              </div>
              <div className="oo-card">
                <h2>Delivery Charges</h2>
                <div className="oo-delivery-fields">
                  {amount("deliveryChargePaise", "Delivery charge (₹)")}
                  {draft.freeDeliveryEnabled &&
                    amount("freeDeliveryMinimumPaise", "Minimum Free Delivery Amount (₹)")}
                </div>
                {toggle("freeDeliveryEnabled", "Enable free delivery over a minimum amount")}
                <p>Delivery charge is a final charge; separate delivery tax is not configured.</p>
              </div>
            </div>
            <div hidden={tab !== 2}>
              <div className="oo-card">
                <h2>Item Stock Settings</h2>
                {toggle(
                  "stockOnly",
                  "Allow ordering as per current inventory stock only",
                  "Checks on-hand quantity at confirmation. Open orders do not reserve stock.",
                )}
                {toggle("hideOutOfStock", "Hide out-of-stock items")}
              </div>
            </div>
          </fieldset>
          <p role="status">{message}</p>
        </form>
      </div>
      {close.confirmation}
    </section>
  );
}
function MoneyField({
  value,
  onChange,
  id,
  invalid,
}: {
  value: number;
  onChange: (value: number) => void;
  id: string;
  invalid: boolean;
}) {
  const [text, setText] = useState(formatScaledInteger(value, 2));
  return (
    <input
      inputMode="decimal"
      id={id}
      aria-invalid={invalid}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseScaledDecimal(e.target.value, 2) ?? Number.NaN);
      }}
    />
  );
}
