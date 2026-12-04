import { Button } from "../../components/Button.tsx";
import { useEffect, useState } from "react";
import { shopperOrdersQuerySchema, type OnlineOrderViewModel } from "@pos/contracts";
import { formatINR } from "@pos/domain";
import { AsyncError, ContentSkeleton } from "../../components/AsyncState.tsx";
import { Modal } from "../../components/Modal.tsx";
import { PagePagination } from "../../components/Pagination.tsx";
import type { StorefrontIntegration } from "./integration.ts";
import { OrderDetails } from "./OnlineOrders.tsx";

type ShopperOrderReader = {
  client: StorefrontIntegration;
  token: string;
  onSessionExpired: () => void;
};
type OrdersPage = Awaited<ReturnType<StorefrontIntegration["orders"]>>;

function sessionExpired(error: unknown) {
  return error instanceof Error && "status" in error && error.status === 401;
}

export function StorefrontPastOrders({ client, token, onSessionExpired }: ShopperOrderReader) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data?: OrdersPage; error?: string }>({});
  const [retry, setRetry] = useState(0);
  const [orderId, setOrderId] = useState<string | null>(null);

  useEffect(() => client.observe?.(() => {
    setOrderId(null);
    setPage(1);
    setRetry((value) => value + 1);
  }), [client]);

  useEffect(() => {
    let current = true;
    setResult({});
    void client.orders(token, { page }).then((data) => {
      if (current) setResult({ data });
    }, (error: unknown) => {
      if (!current) return;
      if (sessionExpired(error)) onSessionExpired();
      else setResult({ error: "Could not load past orders." });
    });
    return () => { current = false; };
  }, [client, token, page, retry, onSessionExpired]);

  const { data, error } = result;
  const pending = !error && (!data || data.page !== page);
  const pageCount = data ? Math.ceil(data.total / data.perPage) : 0;
  const hasNextPage = !!data && data.page < pageCount &&
    shopperOrdersQuerySchema.shape.page.safeParse(page + 1).success;

  return <>
    {pending ? <ContentSkeleton label="Loading past orders" cards={2} /> : error ? (
      <AsyncError title={error} onRetry={() => setRetry((value) => value + 1)} />
    ) : (
      <>
        {data?.total === 0 ? <p>No orders yet.</p> : data?.orders.length === 0 && <p>No orders on this page.</p>}
        {data?.orders.map((order) => (
          <article className="store-cart-line" key={order.id}>
            <div>
              <h3>Order #{order.number}</h3>
              <p>
                {new Date(order.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                {" · "}<span className="oo-status">{order.status}</span>
              </p>
              <p>
                {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {formatINR(order.totalPaise)} · {order.payment === "upi" ? "UPI" : "Cash on Delivery"}
              </p>
            </div>
            <Button type="button" onClick={() => setOrderId(order.id)}>Order Details</Button>
          </article>
        ))}
      </>
    )}
    {(page > 1 || pageCount > 1) && (
      <div className="oo-toolbar" aria-label="Past Orders pages">
        <PagePagination
          page={page} hasNextPage={hasNextPage} pending={pending} onPageChange={setPage}
          status={`Page ${page}${pageCount >= page ? ` of ${pageCount}` : ""}`}
        />
      </div>
    )}
    {orderId && <ShopperOrderDialog client={client} token={token} id={orderId} onSessionExpired={onSessionExpired} onClose={() => setOrderId(null)} />}
  </>;
}

function ShopperOrderDialog({ client, token, id, onSessionExpired, onClose }: ShopperOrderReader & {
  id: string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<{ order?: OnlineOrderViewModel; error?: string }>({});
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    setResult({});
    void client.order(token, id).then(({ order }) => {
      if (current) setResult({ order });
    }, (error: unknown) => {
      if (!current) return;
      if (sessionExpired(error)) onSessionExpired();
      else setResult({ error: "Could not load this order." });
    });
    return () => { current = false; };
  }, [client, token, id, retry, onSessionExpired]);

  return <Modal title="Order details" className="oo-modal" onClose={onClose}>
    {result.order ? <>
      <OrderDetails order={result.order} />
      {result.order.upi && <ShopperUpiInstructions upi={result.order.upi} />}
    </> : result.error ? (
      <AsyncError title={result.error} onRetry={() => setRetry((value) => value + 1)} />
    ) : <ContentSkeleton label="Loading order details" cards={1} />}
  </Modal>;
}

export function ShopperUpiInstructions({ upi }: { upi: NonNullable<OnlineOrderViewModel["upi"]> }) {
  return <div className="oo-card">
    <p>UPI payment instructions · confirm the displayed order amount in your UPI app.</p>
    <img
      className="store-upi-qr"
      alt="UPI payment QR"
      src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(upi.svg)}
      width={220}
      height={220}
    />
    <a href={upi.upiUri}>Open UPI app</a>
  </div>;
}
