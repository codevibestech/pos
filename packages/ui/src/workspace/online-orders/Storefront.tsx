import { definitiveWriteRejection } from "@pos/api-client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { uuidv7 } from "uuidv7";
import { Pencil, Store, ChevronDown, Phone, FileText } from "lucide-react";
import type { StorefrontIntegration } from "./integration.ts";
import {
  normalizeLoginPhone,
  isPhoneInputEdit,
  shopperProfileFormSchema,
  formatShopperDeliveryAddress,
  GST_STATES,
  storeOtpRequestSchema,
  storeOtpVerifySchema,
  type PendingStoreOrder,
  type StoreCart,
  type StoreQuote,
  type OnlineOrderViewModel,
  type LiveCheckoutPending,
  onlineCheckoutSchema,
  onlineCheckoutReviewKey,
  onlineShippingSchema,
  onlineShopperProfileSchema,
  shopperLoginSchema,
  shopperRegisterSchema,
  type PublicStore,
  type ShopperProfile,
} from "@pos/contracts";
import { calcLine, formatINR, formatScaledInteger } from "@pos/domain";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { Modal } from "../../components/Modal.tsx";
import { ContentSkeleton, LoadingSpinner, PendingButton, RefreshIndicator } from "../../components/AsyncState.tsx";
import { PartyInput } from "../parties/PartyFields.tsx";
import { UnsavedNavigation } from "../../components/UnsavedNavigation.tsx";
import { useCredentialExit } from "../../hooks/useCredentialExit.tsx";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { OrderDetails } from "./OnlineOrders.tsx";
import "./online-orders.css";
import "../parties/party-dialog.css";

type StoreClient = StorefrontIntegration;
export type StorefrontStorage = {
  cart: StoreCart["lines"];
  token: string;
  pending: PendingStoreOrder | LiveCheckoutPending | null;
  withCheckout: <T>(work: () => Promise<T>) => Promise<T>;
  savePending: (value: PendingStoreOrder | LiveCheckoutPending | null) => void;
  saveCart: (lines: StoreCart["lines"]) => void;
  saveToken: (token: string) => void;
};
export function StorefrontView({
  slug,
  client,
  storage,
}: {
  slug: string;
  client: StoreClient;
  storage: StorefrontStorage;
}) {
  const base = client.basePath ?? "/store/" + slug,
    location = useLocation(),
    navigate = useNavigate(),
    action = useUIAction();
  const [store, setStore] = useState<PublicStore | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [pendingOrder, setPendingOrder] = useState(storage.pending);
  const [addedItem, setAddedItem] = useState<{ itemId: string; name: string } | null>(null);
  const [lines, setLines] = useState(
      storage.pending
        ? "live" in storage.pending
          ? storage.pending.request.lines
          : storage.pending.request.cart.lines
        : storage.cart,
    ),
    [token, setToken] = useState(storage.token);
  const [profile, setProfile] = useState<ShopperProfile | null>(null),
    [phone, setPhone] = useState("");
  const [addressEditing, setAddressEditing] = useState(false);
  const [quote, setQuote] = useState<StoreQuote | null>(null),
    [quoteError, setQuoteError] = useState(""),
    [quoteLoading, setQuoteLoading] = useState(false);
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [companyOpen, setCompanyOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "upi">("cod");
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const catalogRevision = useRef(0);
  const [catalogQuery, setCatalogQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setCatalogQuery(search.trim().slice(0, 100)), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const [login, setLogin] = useState(false),
    [step, setStep] = useState(0),
    [payment, setPayment] = useState(false);
  const [orders, setOrders] = useState<OnlineOrderViewModel[]>([]),
    [orderTotal, setOrderTotal] = useState(0),
    [orderPage, setOrderPage] = useState(1);
  const [orderReadError, setOrderReadError] = useState("");
  const [showOrder, setShowOrder] = useState(false);
  const [selected, setSelected] = useState<OnlineOrderViewModel | null>(null),
    [reload, setReload] = useState(0),
    [accountLoading, setAccountLoading] = useState(!!storage.token);
  const [profileReadError, setProfileReadError] = useState("");
  const [profileReadAttempt, setProfileReadAttempt] = useState(0);
  const checkoutAfterLogin = useRef(false);
  const profileRetry = profileReadError ? (
    <>
      <p role="alert">{profileReadError}</p>
      <button type="button" onClick={() => setProfileReadAttempt((attempt) => attempt + 1)}>
        Retry loading profile
      </button>
    </>
  ) : null;
  const cart = useMemo(() => ({ lines }), [lines]);
  const checkoutTerms = onlineCheckoutSchema.safeParse({
    ...cart,
    shipping: profile,
    paymentMethod,
  });
  const reviewMatches = !!(
    checkoutTerms.success && quote?.review?.inputKey === onlineCheckoutReviewKey(checkoutTerms.data)
  );
  const intent = useMemo(
    () => ({ id: uuidv7(), mutationId: uuidv7() }),
    [cart, profile, paymentMethod, quote?.review?.token],
  );
  const cartRoute = location.pathname.endsWith("/cart"),
    accountRoute = location.pathname.includes("/account"),
    pastRoute = location.pathname.endsWith("/past-orders"),
    successRoute = location.pathname.endsWith("/order/success");
  useEffect(() => {
    if (!pastRoute) return;
    return client.observe?.(() => {
      setSelected(null);
      setOrders([]);
      setOrderPage(1);
      setReload((value) => value + 1);
    });
  }, [client, pastRoute]);
  useEffect(() => {
    setAddedItem(null);
  }, [location.pathname]);
  useEffect(() => {
    if (!addedItem) return;
    const timer = setTimeout(() => setAddedItem(null), 3500);
    return () => clearTimeout(timer);
  }, [addedItem]);
  useEffect(() => {
    let live = true;
    setError("");
    catalogRevision.current++;
    setLoadingMore(false);
    setCatalogLoading(true);
    void client
      .catalogue(
        client.mode === "live"
          ? {
              ...(catalogQuery ? { q: catalogQuery } : {}),
              ...(category ? { categoryId: category } : {}),
            }
          : undefined,
      )
      .then((result) => {
        if (live) {
          setStore(result);
          setCatalogLoading(false);
        }
      })
      .catch((e) => {
        if (live) {
          setError(e.message);
          setCatalogLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [client, reload, catalogQuery, category]);
  useEffect(() => {
    try {
      storage.saveCart(lines);
    } catch {
      setNotice("Cart storage is unavailable. Keep this tab open until checkout finishes.");
    }
  }, [lines, storage]);
  useEffect(() => {
    let live = true;
    setProfileReadError("");
    setProfile(null);
    setPhone("");
    if (!token) {
      setAccountLoading(false);
      return;
    }
    setAccountLoading(true);
    void client
      .profile(token)
      .then((result) => {
        if (live) {
          setProfile(result.profile);
          setPhone(result.phone);
        }
      })
      .catch((e) => {
        if (live) {
          if (e.status === 401) {
            setNotice(e.message);
            setToken("");
            storage.saveToken("");
          } else {
            setProfileReadError(e.message || "Could not load your profile.");
          }
        }
      })
      .finally(() => {
        if (live) setAccountLoading(false);
      });
    return () => {
      live = false;
    };
  }, [token, client, storage, profileReadAttempt]);
  useEffect(() => {
    let live = true;
    setQuote(null);
    setQuoteError("");
    if (!lines.length) return;
    setQuoteLoading(true);
    void client
      .quote(
        cart,
        client.mode === "live" && token && profile && step === 2 && payment
          ? { token, profile, paymentMethod }
          : undefined,
      )
      .then((result) => {
        if (live) setQuote(result);
      })
      .catch((e) => {
        if (live) {
          setQuoteError(e.message);
          if (client.mode === "live" && e.status === 401) {
            setToken("");
            storage.saveToken("");
            checkoutAfterLogin.current = true;
            setLogin(true);
          }
        }
      })
      .finally(() => {
        if (live) setQuoteLoading(false);
      });
    return () => {
      live = false;
    };
  }, [cart, client, reload, token, profile, step, payment, paymentMethod]);
  useEffect(() => {
    let live = true;
    if (!pastRoute || !token || client.mode === "live") return;
    setAccountLoading(true);
    void client
      .orders(token, { page: orderPage })
      .then((result) => {
        if (live) {
          setOrders(result.orders);
          setOrderTotal(result.total);
        }
      })
      .catch((e) => {
        if (live) setNotice(e.message);
      })
      .finally(() => {
        if (live) setAccountLoading(false);
      });
    return () => {
      live = false;
    };
  }, [pastRoute, token, client, orderPage, reload]);
  useEffect(() => {
    let live = true;
    const id = new URLSearchParams(location.search).get("id");
    if (!successRoute || !id || !token) return;
    setOrderReadError("");
    setSelected(null);
    void client
      .order(token, id)
      .then((result) => {
        if (live) setSelected(result.order);
      })
      .catch((e) => {
        if (live) {
          setOrderReadError(e.message);
          if (e.status === 401) {
            setToken("");
            storage.saveToken("");
            checkoutAfterLogin.current = false;
            setLogin(true);
          }
        }
      });
    return () => {
      live = false;
    };
  }, [successRoute, location.search, token, client, reload]);
  const setQuantity = (itemId: string, qtyMilli: number) => {
    if (pendingOrder) {
      setNotice("Resolve the unconfirmed order before changing the cart.");
      return false;
    }
    setAddedItem(null);
    setLines((current) => [
      ...current.filter((line) => line.itemId !== itemId),
      ...(qtyMilli > 0 ? [{ itemId, qtyMilli }] : []),
    ]);
    setStep(0);
    setPayment(false);
    return true;
  };
  const checkout = () => {
    if (!token) {
      checkoutAfterLogin.current = true;
      setLogin(true);
    } else setStep(1);
  };
  const logout = () => {
    void action.run(async () => {
      await client.logout(token);
      storage.saveToken("");
      setToken("");
      setOrders([]);
      setSelected(null);
      setStep(0);
      void navigate(base);
    });
  };
  const place = () =>
    action.run(
      () =>
        storage.withCheckout(async () => {
          if ((!quote && !pendingOrder) || !token || (!payment && !pendingOrder)) return false;
          if (client.mode === "live") {
            if (pendingOrder && (!("live" in pendingOrder) || pendingOrder.phone !== phone))
              throw new Error(
                "Sign in with the original checkout account to recover this request.",
              );
            const attempt: LiveCheckoutPending =
              pendingOrder && "live" in pendingOrder
                ? pendingOrder
                : {
                    live: true,
                    phone,
                    request: {
                      ...cart,
                      shipping: onlineShippingSchema.parse(profile),
                      paymentMethod,
                      mutationId: intent.mutationId,
                      quoteToken: quote?.review?.token ?? "",
                    },
                  };
            if (
              !pendingOrder &&
              (!quote?.review || !reviewMatches || Date.parse(quote.review.expiresAt) <= Date.now())
            ) {
              setReload((n) => n + 1);
              throw new Error("Quote expired. Review the fresh quote before confirming.");
            }
            storage.savePending(attempt);
            setPendingOrder(attempt);
            try {
              const result = await client.submitLive!(token, attempt.request);
              setSelected(result.order);
              setNotice("");
              try {
                storage.savePending(null);
                setPendingOrder(null);
              } catch {
                setNotice(
                  "Order placed. Local recovery could not be cleared; replaying the original request is safe.",
                );
              }
              setLines([]);
              setStep(0);
              void navigate(base + "/order/success?id=" + result.order.id);
              return true;
            } catch (e) {
              const status = e && typeof e === "object" && "status" in e ? Number(e.status) : 0;
              if (!pendingOrder && definitiveWriteRejection(e) && status !== 401) {
                storage.savePending(null);
                setPendingOrder(null);
                setPayment(false);
                setReload((n) => n + 1);
                if (e && typeof e === "object" && "code" in e && e.code === "checkout_changed") {
                  setNotice("Checkout terms changed. Review and select payment again.");
                  return false;
                }
              }
              if (status === 401) {
                setToken("");
                storage.saveToken("");
                setLogin(true);
              }
              throw e;
            }
          }
          if (pendingOrder && pendingOrder.phone !== phone)
            throw new Error(
              "Sign in with the original checkout account to resolve the unconfirmed order.",
            );
          const attempt = (pendingOrder && !("live" in pendingOrder) ? pendingOrder : null) ?? {
            phone,
            request: {
              ...intent,
              cart,
              expectedQuote: quote!,
              payment: "cash-on-delivery" as const,
            },
          };
          storage.savePending(attempt);
          setPendingOrder(attempt);
          try {
            const result = await client.place(token, attempt.request);
            setSelected(result.order);
            setLines([]);
            setStep(0);
            setPendingOrder(null);
            try {
              storage.savePending(null);
            } catch {
              setNotice(
                "Order placed. Local recovery record could not be cleared; retrying it is safe.",
              );
            }
            void navigate(base + "/order/success?id=" + result.order.id);
            return true;
          } catch (e) {
            const status = (e as { status?: number }).status;
            if (definitiveWriteRejection(e) && status !== 401) {
              storage.savePending(null);
              setPendingOrder(null);
            }
            if (status === 401) {
              setToken("");
              storage.saveToken("");
              checkoutAfterLogin.current = true;
              setLogin(true);
            }
            setReload((n) => n + 1);
            throw e;
          }
        }),
      intent,
    );
  if (!store)
    return (
      <main className="store-shell">
        {client.mode !== "live" && <p className="store-demo-note">UI preview · Checkout creates a demo order in this browser only.</p>}
        {error ? <p role="alert">{error}</p> : <ContentSkeleton label="Loading store" />}
        {error && <button onClick={() => setReload((n) => n + 1)}>Retry</button>}
      </main>
    );
  const categories = store.categories
    ? store.categories.map((c) => [c.id, c.name] as [string, string])
    : [
        ...new Map(
          store.items
            .filter((item) => item.categoryId && item.categoryName)
            .map((item) => [item.categoryId!, item.categoryName!]),
        ).entries(),
      ];
  const visible = store.items.filter(
    (item) =>
      (client.mode === "live" || !category || item.categoryId === category) &&
      (client.mode === "live" ||
        (item.name + " " + (item.description ?? ""))
          .toLocaleLowerCase()
          .includes(search.toLocaleLowerCase())),
  );
  const summary = (
    <aside className="oo-card store-summary">
      <h2>Order Summary</h2>
      {client.mode === "live" && !quote?.review && (
        <p>
          Estimated amount. Review final prices, delivery and availability after entering your
          address and choosing payment.
        </p>
      )}
      {quoteLoading && <RefreshIndicator />}
      {quoteError && (
        <p role="alert" className="oo-error">
          {quoteError}
          <button onClick={() => setReload((n) => n + 1)}>Retry quote</button>
        </p>
      )}
      {quote && (
        <>
          <p>
            Items ({lines.length}) <strong>{formatINR(quote.taxablePaise)}</strong>
          </p>
          <p>
            GST / cess <strong>{formatINR(quote.taxPaise)}</strong>
          </p>
          <p>
            Delivery <strong>{formatINR(quote.deliveryPaise)}</strong>
          </p>
          <hr />
          <p>
            Order Total <strong>{formatINR(quote.totalPaise)}</strong>
          </p>
        </>
      )}
      {step < 2 && (
        <button
          className="oo-primary"
          disabled={
            (!quote && client.mode !== "live") ||
            quoteLoading ||
            action.pending ||
            accountLoading ||
            (step === 1 && (!profile || addressEditing))
          }
          onClick={
            step === 0
              ? checkout
              : () => {
                  if (profile) setStep(2);
                }
          }
        >
          {step === 0 ? "Checkout" : "Continue"}
        </button>
      )}
    </aside>
  );
  return (
    <div className="store-app">
      <header className="store-header">
        <Link to={base} className="store-title">
          {store.name}
        </Link>
        {!cartRoute && (
          <input
            aria-label="Search items"
            type="search"
            placeholder="Search items…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (accountRoute || successRoute) void navigate(base);
            }}
          />
        )}
        <Link to={base + "/account/profile"}>Account</Link>
        <Link className="oo-button oo-primary" to={base + "/cart"}>
          {lines.length ? `${lines.length} items` : "Cart"}
        </Link>
      </header>
      <main className="store-shell">
        <p role="status">
          {notice ||
            (addedItem &&
            !cartRoute &&
            !accountRoute &&
            !successRoute &&
            lines.some((line) => line.itemId === addedItem.itemId)
              ? addedItem.name + " added to cart"
              : "")}
        </p>
        {pendingOrder && (
          <div className="oo-card">
            <p>
              An order confirmation is unresolved. Retry the original request to check whether it
              was placed. Cart changes are paused.
            </p>
            <button
              disabled={action.pending || accountLoading}
              onClick={() => {
                if (!token) {
                  setLogin(true);
                  return;
                }
                void place();
              }}
            >
              Retry original order
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="oo-error">
            {error}
          </p>
        )}
        {cartRoute ? (
          <>
            <div className="oo-toolbar">
              <h1>My Cart</h1>
              <Link className="oo-button" to={base}>
                Back to shopping
              </Link>
            </div>
            <ol className="store-steps">
              {["Cart", "Delivery Address", "Payment"].map((label, index) => (
                <li key={label} aria-current={index === step ? "step" : undefined}>
                  <button disabled={index > step} onClick={() => setStep(index)}>
                    {index + 1} {label}
                  </button>
                </li>
              ))}
            </ol>
            {!lines.length ? (
              <div className="oo-card">
                <h2>Your cart is empty</h2>
                <Link to={base}>Browse items</Link>
              </div>
            ) : (
              <div className="store-checkout">
                <section className="oo-card">
                  {step === 0 ? (
                    <>
                      <h2>My cart ({lines.length} Items)</h2>
                      {lines.map((line) => {
                        const item = store.items.find((item) => item.id === line.itemId);
                        return (
                          <div className="store-cart-line" key={line.itemId}>
                            <div>
                              <h3>{item?.name ?? "Item unavailable"}</h3>
                              <small>{item?.unit}</small>
                            </div>
                            <Quantity
                              value={line.qtyMilli}
                              onChange={(qty) => setQuantity(line.itemId, qty)}
                            />
                            <button
                              title="Remove from cart"
                              aria-label={"Remove " + (item?.name ?? "item")}
                              onClick={() => setQuantity(line.itemId, 0)}
                            >
                              Remove
                            </button>
                          </div>
                        );
                      })}
                    </>
                  ) : step === 1 ? (
                    <>
                      <h2>Delivery Address</h2>
                      {accountLoading ? (
                        <LoadingSpinner label="Loading delivery address" />
                      ) : profileRetry ?? (token ? (
                        <CustomerProfile
                          key={token}
                          delivery
                          live={client.mode === "live"}
                          initial={profile}
                          phone={phone}
                          onEditingChange={setAddressEditing}
                          save={async (mutationId, value) => {
                            const result = await client.saveProfile(token, mutationId, value);
                            setProfile(result.profile);
                          }}
                        />
                      ) : (
                        <p>Sign in to enter your delivery address.</p>
                      ))}
                    </>
                  ) : (
                    <>
                      <h2>Select payment method</h2>
                      {client.mode === "live" && store.upiEnabled && (
                        <div className="oo-card">
                          <label className="oo-toggle">
                            <input
                              type="radio"
                              name="payment"
                              checked={payment && paymentMethod === "upi"}
                              onChange={() => {
                                setPaymentMethod("upi");
                                setPayment(true);
                              }}
                            />
                            Pay with UPI
                          </label>
                          <p>
                            Payment instructions appear after the order is placed. Selecting UPI
                            does not confirm receipt.
                          </p>
                          {payment && paymentMethod === "upi" && (
                            <button
                              className="oo-primary"
                              disabled={
                                !quote?.review || !reviewMatches || quoteLoading || action.pending
                              }
                              onClick={() => void place()}
                            >
                              Confirm Order
                            </button>
                          )}
                        </div>
                      )}
                      {store.cashOnDelivery ? (
                        <div className="oo-card">
                          <label className="oo-toggle">
                            <input
                              type="radio"
                              name="payment"
                              checked={payment && paymentMethod === "cod"}
                              onChange={() => {
                                setPaymentMethod("cod");
                                setPayment(true);
                              }}
                            />
                            Pay cash on delivery
                          </label>
                          <p>Pay at delivery. This order does not record payment received.</p>
                          {payment && paymentMethod === "cod" && (
                            <button
                              className="oo-primary"
                              disabled={
                                !quote ||
                                quoteLoading ||
                                action.pending ||
                                (client.mode === "live" && (!quote.review || !reviewMatches))
                              }
                              onClick={() => {
                                void place();
                              }}
                            >
                              Confirm Order
                            </button>
                          )}
                        </div>
                      ) : (
                        !store.upiEnabled && (
                          <p>No payment method available. Please contact the store.</p>
                        )
                      )}
                    </>
                  )}
                </section>
                {summary}
              </div>
            )}
          </>
        ) : successRoute ? (
          <section className="store-success">
            <div className="store-success-icon" aria-hidden="true">
              ✓
            </div>
            <h1>{selected ? "Order Successfully Placed!" : "Order status"}</h1>
            {selected ? (
              <>
                <div className="oo-card store-success-card">
                  <p>Status: {selected.status}</p>
                  <h2>
                    Order No. <strong>#{selected.number}</strong>
                  </h2>
                  <p>
                    Recipient <span>{selected.recipient?.name ?? "—"}</span>
                  </p>
                  <p>
                    Mobile number <span>{selected.phone}</span>
                  </p>
                  <p>
                    Address{" "}
                    <span>
                      {selected.recipient
                        ? formatShopperDeliveryAddress(selected.recipient)
                        : "Full shipping details are unavailable here. Contact the store with your order number."}
                    </span>
                  </p>
                  <p>
                    Payment{" "}
                    <span>
                      {selected.payment === "upi"
                        ? "UPI · receipt unconfirmed"
                        : "Cash on Delivery"}
                    </span>
                  </p>
                  <hr />
                  <p>
                    Order Total{" "}
                    <strong>
                      {formatINR(selected.totalPaise ?? selected.quote?.totalPaise ?? 0)}
                    </strong>
                  </p>
                </div>
                {selected.upi && (
                  <div className="oo-card">
                    <p>
                      UPI payment instructions · confirm the displayed order amount in your UPI app.
                    </p>
                    <img
                      className="store-upi-qr"
                      alt="UPI payment QR"
                      src={
                        "data:image/svg+xml;charset=utf-8," + encodeURIComponent(selected.upi.svg)
                      }
                      width={220}
                      height={220}
                    />
                    <a href={selected.upi.upiUri}>Open UPI app</a>
                  </div>
                )}
                <button className="oo-button" onClick={() => setShowOrder(true)}>
                  View Order
                </button>
                {client.mode === "live" && (
                  <button className="oo-button" onClick={() => setReload((n) => n + 1)}>
                    Refresh order status
                  </button>
                )}
              </>
            ) : (
              <div>
                {orderReadError ? <p role="alert">{orderReadError}</p> : token ? <ContentSkeleton label="Loading your order" /> : <p>Sign in to the original store account to view this order.</p>}
                {orderReadError && token && (
                  <button onClick={() => setReload((n) => n + 1)}>Retry order status</button>
                )}
                {!token && (
                  <button
                    onClick={() => {
                      checkoutAfterLogin.current = false;
                      setLogin(true);
                    }}
                  >
                    Sign in
                  </button>
                )}
              </div>
            )}
            <Link className="oo-button oo-primary" to={base}>
              Back to shopping
            </Link>
          </section>
        ) : accountRoute ? (
          <>
            <h1>Account</h1>
            <div className="store-account">
              <nav className="oo-card">
                <Link to={base + "/account/profile"}>Profile</Link>
                <Link to={base + "/account/past-orders"}>Past Orders</Link>
                {token && (
                  <button
                    disabled={action.pending}
                    title={
                      client.mode === "live" ? "Clears the store session on this tab" : undefined
                    }
                    onClick={logout}
                  >
                    Logout
                  </button>
                )}
              </nav>
              <section className="oo-card">
                {!token ? (
                  <>
                    <p>
                      {client.mode === "live"
                        ? "Sign in to enter an address for checkout. Track a known order using its confirmation link."
                        : "Sign in to manage your profile and view your orders."}
                    </p>
                    <button
                      className="oo-primary"
                      onClick={() => {
                        checkoutAfterLogin.current = false;
                        setLogin(true);
                      }}
                    >
                      Sign in with mobile
                    </button>
                  </>
                ) : accountLoading ? (
                  <LoadingSpinner label="Loading account" />
                ) : pastRoute ? (
                  <>
                    <h2>Past Orders</h2>
                    {client.mode === "live" ? (
                      <p>
                        Your full order history is not available yet. Use your order confirmation
                        link to track an order.
                      </p>
                    ) : (
                      !orders.length && <p>No orders yet.</p>
                    )}
                    {orders.map((order) => (
                      <article className="store-cart-line" key={order.id}>
                        <div>
                          <h3>Order #{order.number}</h3>
                          <p>
                            {new Date(order.createdAt).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            })}
                          </p>
                          <p>
                            {order.quote?.lines.length ?? "—"} items ·{" "}
                            {formatINR(order.totalPaise ?? order.quote?.totalPaise ?? 0)} · Cash on
                            Delivery
                          </p>
                        </div>
                        <button onClick={() => setSelected(order)}>Order Details</button>
                      </article>
                    ))}
                    <div className="oo-toolbar">
                      <button disabled={orderPage === 1} onClick={() => setOrderPage((n) => n - 1)}>
                        Previous
                      </button>
                      <span>Page {orderPage}</span>
                      <button
                        disabled={orderPage * 25 >= orderTotal}
                        onClick={() => setOrderPage((n) => n + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2>Profile</h2>
                    {profileRetry ?? (
                      <CustomerProfile
                        key={token}
                        live={client.mode === "live"}
                        phone={phone}
                        initial={profile}
                        save={async (mutationId, value) => {
                          const result = await client.saveProfile(token, mutationId, value);
                          setProfile(result.profile);
                        }}
                      />
                    )}
                  </>
                )}
              </section>
            </div>
          </>
        ) : (
          <div className="store-catalogue">
            <aside>
              <nav className="oo-card">
                <button
                  aria-current={!category ? "page" : undefined}
                  onClick={() => setCategory("")}
                >
                  {client.mode === "live" ? "Loaded" : "All"} ({store.items.length})
                </button>
                {categories.map(([id, name]) => (
                  <button
                    key={id}
                    aria-current={category === id ? "page" : undefined}
                    onClick={() => setCategory(id)}
                  >
                    {name}
                  </button>
                ))}
              </nav>
              <div className="oo-card store-business-card">
                <div className="store-business-icon">
                  <Store size={22} aria-hidden="true" />
                </div>
                <h2>{store.name}</h2>
                {store.tagline && <p className="store-business-tagline">{store.tagline}</p>}
                <div className="store-minimum">
                  <span>Minimum order</span>
                  <strong>
                    {store.minimumOrderPaise ? formatINR(store.minimumOrderPaise) : "No minimum"}
                  </strong>
                </div>
                <button
                  className="store-business-toggle"
                  onClick={() => setCompanyOpen((v) => !v)}
                  aria-expanded={companyOpen}
                >
                  <span>Store details</span>
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                {companyOpen && (
                  <>
                    <div className="store-business-details">
                      <div>
                        <Phone size={15} aria-hidden="true" />
                        <section>
                          <small>Contact</small>
                          {store.phone ? (
                            <a href={"tel:" + store.phone}>{store.phone}</a>
                          ) : (
                            <p>Phone not shared by this store</p>
                          )}
                        </section>
                      </div>
                      <div>
                        <FileText size={15} aria-hidden="true" />
                        <section>
                          <small>Order policy</small>
                          <p>{store.policy || "Contact the store for order policies."}</p>
                        </section>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </aside>
            <section aria-busy={catalogLoading}>
              {catalogLoading && <RefreshIndicator />}
              <h1>
                {category ? categories.find(([id]) => id === category)?.[1] : "All"} (
                {visible.length}
                {client.mode === "live" ? " loaded" : ""})
              </h1>
              <div className="store-grid">
                {!visible.length && (
                  <div className="store-empty">
                    <span aria-hidden="true">◇</span>
                    <h2>{search || category ? "No matching items" : "No items available yet"}</h2>
                    <p>
                      {search || category
                        ? "Try another search or browse a different category."
                        : "Check back soon or contact the store for availability."}
                    </p>
                  </div>
                )}
                {visible.map((item) => {
                  const qty = lines.find((line) => line.itemId === item.id)?.qtyMilli ?? 0;
                  const tax = calcLine(
                    {
                      qtyMilli: 1000,
                      ratePaise: item.pricePaise,
                      gstRateBp: item.gstRateBp,
                      cessRateBp: item.cessRateBp,
                      rateIsInclusive: item.priceIsInclusive,
                    },
                    "inter",
                  );
                  return (
                    <article className="store-product" key={item.id}>
                      <div className="store-placeholder" aria-label="No item image">
                        ◇
                      </div>
                      <h2>{item.name}</h2>
                      {item.description && <p>{item.description}</p>}
                      <small>{item.unit}</small>
                      <div className="oo-toolbar">
                        <span>
                          {item.mrpPaise !== null && (
                            <del className="store-mrp">{formatINR(item.mrpPaise)}</del>
                          )}
                          <strong>{formatINR(tax.totalPaise)}</strong>
                          {item.wholesalePricePaise !== null && (
                            <small className="store-wholesale">
                              Wholesale{" "}
                              {formatINR(
                                calcLine(
                                  {
                                    qtyMilli: 1000,
                                    ratePaise: item.wholesalePricePaise,
                                    gstRateBp: item.gstRateBp,
                                    cessRateBp: item.cessRateBp,
                                    rateIsInclusive:
                                      item.wholesalePriceIsInclusive ?? item.priceIsInclusive,
                                  },
                                  "inter",
                                ).totalPaise,
                              )}
                              {item.wholesaleMinQtyMilli
                                ? " from " +
                                  formatScaledInteger(item.wholesaleMinQtyMilli, 3) +
                                  " " +
                                  item.unit
                                : ""}
                            </small>
                          )}
                        </span>
                        {qty ? (
                          <Quantity
                            value={qty}
                            max={item.availableQtyMilli}
                            onChange={(value) => setQuantity(item.id, value)}
                          />
                        ) : (
                          <button
                            disabled={
                              catalogLoading ||
                              (item.availableQtyMilli !== null && item.availableQtyMilli < 1000) ||
                              (store.stockOnly && item.inStock === false)
                            }
                            onClick={() => {
                              if (setQuantity(item.id, 1000))
                                setAddedItem({ itemId: item.id, name: item.name });
                            }}
                          >
                            + ADD
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>
      <footer className="store-footer">
        <strong>{store.name}</strong>
        {store.phone && (
          <>
            <a href={"tel:" + store.phone}>{store.phone}</a>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={"https://wa.me/" + store.phone.replace("+", "")}
            >
              WhatsApp
            </a>
          </>
        )}
        <details>
          <summary>Order policy</summary>
          <p>{store.policy || "Contact the store for order policies."}</p>
        </details>
        {store.branding && <span>Store powered by POS</span>}
      </footer>
      {client.mode === "live" &&
        store.nextOffset !== null &&
        store.nextOffset !== undefined &&
        !cartRoute &&
        !accountRoute && (
          <button
            className="oo-button"
            disabled={loadingMore || catalogLoading}
            onClick={() => {
              const requestRevision = catalogRevision.current;
              setLoadingMore(true);
              void client
                .catalogue({
                  offset: store.nextOffset!,
                  ...(catalogQuery ? { q: catalogQuery } : {}),
                  ...(category ? { categoryId: category } : {}),
                })
                .then((next) => {
                  if (catalogRevision.current !== requestRevision) return;
                  setStore((current) =>
                    current
                      ? {
                          ...next,
                          items: [
                            ...new Map(
                              [...current.items, ...next.items].map((item) => [item.id, item]),
                            ).values(),
                          ],
                        }
                      : next,
                  );
                })
                .catch((e) => setNotice(e.message))
                .finally(() => {
                  if (catalogRevision.current === requestRevision) setLoadingMore(false);
                });
            }}
          >
            Load more items
          </button>
        )}
      {login && client.mode === "live" && (
        <PasswordShopperLogin
          client={client}
          onClose={() => setLogin(false)}
          onSuccess={(value) => {
            storage.saveToken(value);
            setToken(value);
            setLogin(false);
            setReload((n) => n + 1);
            if (checkoutAfterLogin.current) setStep(1);
          }}
        />
      )}
      {login && client.mode !== "live" && (
        <ShopperLogin
          client={client}
          mock={store.mockOtp}
          onClose={() => setLogin(false)}
          onSuccess={(result) => {
            storage.saveToken(result);
            setToken(result);
            setLogin(false);
            if (checkoutAfterLogin.current) setStep(1);
          }}
        />
      )}
      {selected && (!successRoute || showOrder) && (
        <Modal
          title="Order details"
          className="oo-modal"
          onClose={() => {
            setShowOrder(false);
            if (!successRoute) setSelected(null);
          }}
        >
          <OrderDetails order={selected} />
        </Modal>
      )}
    </div>
  );
}
function Quantity({
  value,
  max,
  onChange,
}: {
  value: number;
  max?: number | null;
  onChange: (value: number) => void;
}) {
  return (
    <div className="store-quantity">
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => onChange(Math.max(0, value - 1000))}
      >
        −
      </button>
      <span>{formatScaledInteger(value, 3).replace(/\.?0+$/, "")}</span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={value >= 1_000_000_000 || (max != null && value + 1000 > max)}
        onClick={() => onChange(value + 1000)}
      >
        +
      </button>
    </div>
  );
}
function CustomerProfile({
  initial,
  phone,
  save,
  onEditingChange,
  delivery = false,
  live = false,
}: {
  initial: ShopperProfile | null;
  phone: string;
  save: (mutationId: string, value: ShopperProfile) => Promise<void>;
  onEditingChange?: (editing: boolean) => void;
  delivery?: boolean;
  live?: boolean;
}) {
  const [draft, setDraft] = useState<ShopperProfile>(initial ?? { name: "", address: "" }),
    [editing, setEditing] = useState(!initial),
    [message, setMessage] = useState("");
  const [saved, setSaved] = useState(initial ?? { name: "", address: "" });
  useEffect(() => {
    onEditingChange?.(editing);
    return () => onEditingChange?.(false);
  }, [editing, onEditingChange]);
  const formRef = useRef<HTMLFormElement>(null);
  const stateId = useId(),
    addressId = useId();
  const action = useUIAction(),
    validation = useFormValidation(
      live ? onlineShopperProfileSchema : shopperProfileFormSchema,
      draft,
    );
  const intent = useMemo(() => ({ mutationId: uuidv7() }), [draft]);
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(saved);
  const submit = () => {
    const value = validation.validate();
    if (!value) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>(`[name="${validation.firstError}"]`)?.focus(),
      );
      return Promise.resolve(false);
    }
    return action.run(async () => {
      await save(intent.mutationId, value);
      setSaved(value);
      setEditing(false);
      setMessage("Details saved");
      return true;
    }, intent);
  };
  const close = useUnsavedClose({
    dirty,
    onClose: () => {
      setDraft(saved);
      setEditing(false);
    },
    onSave: submit,
    savingDisabled: action.pending,
  });
  const edit = () => {
    setDraft({ ...saved });
    validation.reset();
    setMessage("");
    setEditing(true);
  };
  if (delivery && !editing)
    return saved.name && saved.address ? (
      <div className="store-address-option">
        <input
          type="radio"
          name="delivery-address"
          checked
          readOnly
          aria-label={`Deliver to ${saved.name}, ${formatShopperDeliveryAddress(saved)}`}
        />
        <div>
          <h3>{saved.name}</h3>
          <p>{formatShopperDeliveryAddress(saved)}</p>
        </div>
        <button type="button" onClick={edit}>
          <Pencil size={14} aria-hidden="true" />
          Edit
        </button>
      </div>
    ) : (
      <div className="store-address-empty">
        <p>Add your delivery address to continue.</p>
        <button type="button" onClick={edit}>
          Add Delivery Address
        </button>
      </div>
    );
  const form = (
    <form
      ref={formRef}
      className="store-profile-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <UnsavedNavigation
        dirty={dirty}
        onSave={submit}
        onDiscard={() => {
          setDraft(saved);
          setEditing(false);
        }}
        savingDisabled={action.pending}
      />
      <div className="store-profile-fields">
        <fieldset disabled={!editing || action.pending}>
          <PartyInput
            name="name"
            label="Your name"
            required
            maxLength={120}
            autoComplete="name"
            value={draft.name}
            error={validation.errors.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <PartyInput label="Mobile number" type="tel" readOnly value={phone} autoComplete="tel" />
          <div className="party-form-field">
            <label htmlFor={stateId} className="outlined-field-caption">
              State <em aria-hidden="true">*</em>
            </label>
            <select
              id={stateId}
              name="stateCode"
              required
              autoComplete="address-level1"
              value={draft.stateCode ?? ""}
              aria-invalid={!!validation.errors.stateCode}
              aria-describedby={validation.errors.stateCode ? `${stateId}-error` : undefined}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  stateCode: e.target.value ? Number(e.target.value) : undefined,
                })
              }
            >
              <option value="">Select state</option>
              {GST_STATES.map((state) => (
                <option key={state.code} value={state.code}>
                  {state.label}
                </option>
              ))}
            </select>
            {validation.errors.stateCode && (
              <p id={`${stateId}-error`} className="party-form-error" role="alert">
                {validation.errors.stateCode}
              </p>
            )}
          </div>
          {live && (
            <>
              <PartyInput
                name="city"
                label="City"
                required
                maxLength={200}
                value={draft.city ?? ""}
                error={validation.errors.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              />
              <PartyInput
                name="pincode"
                label="PIN code"
                required
                maxLength={6}
                inputMode="numeric"
                value={draft.pincode ?? ""}
                error={validation.errors.pincode}
                onChange={(e) => setDraft({ ...draft, pincode: e.target.value })}
              />
            </>
          )}
          <div className="party-form-field">
            <label htmlFor={addressId} className="outlined-field-caption">
              Address details <em aria-hidden="true">*</em>
            </label>
            <textarea
              id={addressId}
              name="address"
              required
              maxLength={1000}
              autoComplete="street-address"
              value={draft.address}
              aria-invalid={!!validation.errors.address}
              aria-describedby={validation.errors.address ? `${addressId}-error` : undefined}
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            />
            {validation.errors.address && (
              <p id={`${addressId}-error`} className="party-form-error" role="alert">
                {validation.errors.address}
              </p>
            )}
          </div>
        </fieldset>
      </div>
      {editing ? (
        <footer className="store-profile-actions">
          <button type="button" disabled={action.pending} onClick={close.requestClose}>
            Cancel
          </button>
          <PendingButton className="oo-primary" pending={action.pending} type="submit">
            {delivery ? "Save address" : "Save details"}
          </PendingButton>
        </footer>
      ) : (
        <button type="button" onClick={edit}>
          Edit
        </button>
      )}
      <p role="status">{message}</p>
      {close.confirmation}
    </form>
  );
  return delivery ? (
    <Modal
      title={saved.name ? "Edit Delivery Address" : "Add Delivery Address"}
      className="oo-modal store-address-modal"
      onClose={() => {
        if (!action.pending) close.requestClose();
      }}
    >
      {form}
    </Modal>
  ) : (
    form
  );
}
function PasswordShopperLogin({
  client,
  onSuccess,
  onClose,
}: {
  client: StoreClient;
  onSuccess: (token: string) => void;
  onClose: () => void;
}) {
  const [register, setRegister] = useState(false),
    [draft, setDraft] = useState({ phone: "", password: "" });
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const validation = useFormValidation(
    register ? shopperRegisterSchema : shopperLoginSchema,
    draft,
  );
  const action = useUIAction();
  const exit = useCredentialExit({
    dirty: !!(draft.phone || draft.password),
    pending: action.pending,
    discard: () => setDraft({ phone: "", password: "" }),
    onClose,
  });
  const revision = useMemo(() => ({}), [draft, register]);
  const submit = () => {
    const input = validation.validate();
    if (!input) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return Promise.resolve(false);
    }
    return action.run(async () => {
      try {
        setError("");
        const result = await client.signIn!(input, register);
        onSuccess(result.accessToken);
        return true;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not sign in.");
        return false;
      }
    }, revision);
  };
  return (
    <Modal
      title={register ? "Create store account" : "Sign in to store"}
      className="oo-modal store-login-modal"
      onClose={() => {
        if (!action.pending) exit.requestClose();
      }}
    >
      <form
        ref={formRef}
        className="store-login-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="store-login-intro">
          {register
            ? "Use your mobile number and set a password."
            : "Enter your mobile number and password."}
        </p>
        <fieldset disabled={action.pending} className="store-login-fields">
          <PartyInput
            name="phone"
            label="Mobile number"
            required
            type="tel"
            autoComplete="tel"
            value={draft.phone}
            error={validation.errors.phone}
            onChange={(e) => {
              if (isPhoneInputEdit(e.target.value)) setDraft({ ...draft, phone: e.target.value });
            }}
          />
          <PartyInput
            name="password"
            label="Password"
            required
            type="password"
            maxLength={128}
            autoComplete={register ? "new-password" : "current-password"}
            value={draft.password}
            error={validation.errors.password}
            onChange={(e) => setDraft({ ...draft, password: e.target.value })}
          />
        </fieldset>
        <p role="alert" className="oo-error">
          {error}
        </p>
        <PendingButton type="submit" className="oo-primary" pending={action.pending}>
          {register ? "Create account" : "Sign in"}
        </PendingButton>
        <button
          type="button"
          className="store-login-switch"
          disabled={action.pending}
          onClick={() => {
            setRegister((v) => !v);
            setDraft({ ...draft, password: "" });
            setError("");
            validation.reset();
          }}
        >
          {register ? "Already have an account? Sign in" : "Create an account"}
        </button>
        {exit.confirmation}
      </form>
    </Modal>
  );
}
function ShopperLogin({
  client,
  mock,
  onSuccess,
  onClose,
}: {
  client: StoreClient;
  mock: boolean;
  onSuccess: (token: string) => void;
  onClose: () => void;
}) {
  const [phone, setPhone] = useState(""),
    [code, setCode] = useState(""),
    [challenge, setChallenge] = useState<{
      challengeId: string;
      expiresAt: string;
      retryAfterSeconds: number;
      mock: boolean;
    } | null>(null),
    [resendAt, setResendAt] = useState(0),
    [now, setNow] = useState(Date.now());
  const action = useUIAction(),
    [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const sendIntent = useMemo(() => ({}), [phone, challenge]),
    verifyIntent = useMemo(() => ({}), [code, challenge]);
  const send = () =>
    action.run(async () => {
      const input = storeOtpRequestSchema.safeParse({ phone: normalizeLoginPhone(phone) });
      if (!input.success) {
        setError("Enter a valid mobile number with country code or a 10-digit Indian number.");
        return false;
      }
      const result = await client.requestOtp(input.data.phone);
      setChallenge(result);
      setResendAt(Date.now() + result.retryAfterSeconds * 1000);
      setCode("");
      setError("");
      return true;
    }, sendIntent);
  const verify = () =>
    action.run(async () => {
      const input = storeOtpVerifySchema.safeParse({ challengeId: challenge?.challengeId, code });
      if (!input.success) {
        setError("Enter all six OTP digits.");
        return false;
      }
      const result = await client.verifyOtp(input.data.challengeId, input.data.code);
      onSuccess(result.token);
      return true;
    }, verifyIntent);
  return (
    <Modal
      title="Mobile number verification"
      className="oo-modal store-login-modal"
      onClose={() => {
        if (!action.pending) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void (challenge ? verify() : send());
        }}
      >
        <p>Enter your mobile number to Login / Sign up</p>
        {mock && <p className="store-mock">UI demo: use OTP 123456. No SMS is sent.</p>}
        {!mock && <p>SMS login is not configured for this store.</p>}
        <label>
          Mobile number
          <input
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            disabled={!!challenge || action.pending}
            onChange={(e) => {
              if (isPhoneInputEdit(e.target.value)) setPhone(e.target.value);
            }}
          />
        </label>
        {challenge && (
          <>
            <button
              type="button"
              disabled={action.pending}
              onClick={() => {
                setChallenge(null);
                setCode("");
              }}
            >
              Edit phone
            </button>
            <SixDigitCode value={code} onChange={setCode} disabled={action.pending} />
            <button
              type="button"
              disabled={now < resendAt || action.pending}
              onClick={() => {
                void send();
              }}
            >
              {now < resendAt
                ? `Resend in ${Math.ceil((resendAt - now) / 1000)} seconds`
                : "Resend OTP"}
            </button>
          </>
        )}
        <p role="alert" className="oo-error">
          {error}
        </p>
        <button type="submit" className="oo-primary" disabled={!mock || action.pending}>
          {challenge ? "Verify and continue" : "Send OTP"}
        </button>
      </form>
    </Modal>
  );
}
function SixDigitCode({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digit = (index: number, text: string) => {
    const digits = value.padEnd(6, "_").split("");
    digits[index] = text || "_";
    onChange(digits.join(""));
    if (text) refs.current[index + 1]?.focus();
  };
  return (
    <fieldset className="store-otp-group">
      <legend>Enter OTP</legend>
      <div className="store-otp-digits">
        {Array.from({ length: 6 }, (_, index) => (
          <input
            key={index}
            ref={(element) => {
              refs.current[index] = element;
            }}
            autoFocus={index === 0}
            disabled={disabled}
            aria-label={`OTP digit ${index + 1}`}
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={value[index] && value[index] !== "_" ? value[index] : ""}
            onChange={(event) => {
              if (/^\d?$/.test(event.target.value)) digit(index, event.target.value);
            }}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text").trim();
              if (/^\d{1,6}$/.test(text)) {
                event.preventDefault();
                onChange(text.padEnd(6, "_"));
                refs.current[Math.min(text.length, 5)]?.focus();
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") refs.current[index - 1]?.focus();
              if (event.key === "ArrowRight") refs.current[index + 1]?.focus();
              if (event.key === "Backspace" && !event.currentTarget.value)
                refs.current[index - 1]?.focus();
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
