import { useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { OnlineOrdersView, OnlineOrderQuotationView, type OnlineOrdersIntegration } from "@pos/ui";
import { ONLINE_ORDER_QUOTATION_PATH } from "@pos/contracts";
import { useAuth } from "../platform/AuthProvider";
import { createMerchantOrdersPreview } from "../platform/onlineOrdersPreview";

export default function OnlineOrders({
  settingsPage = false,
  quotationPage = false,
  conversion = false,
  historyPage = false,
}: {
  settingsPage?: boolean;
  quotationPage?: boolean;
  conversion?: boolean;
  historyPage?: boolean;
}) {
  const { context, session } = useAuth();
  const navigate = useNavigate(),
    { orderId = "" } = useParams();
  const location = useLocation();
  const preview = location.pathname.startsWith("/preview/");
  const userId = context?.userId ?? "demo",
    businessId = context?.businessId ?? "demo";
  const businessName =
    session?.businesses.find((business) => business.id === businessId)?.name ??
    "BALAJI POS ( BARELLY)";
  const client = useMemo<OnlineOrdersIntegration>(
    () => createMerchantOrdersPreview(businessId, businessName),
    [businessId, businessName],
  );
  const quotationBase = preview
    ? "/preview/online-orders/quotation/view"
    : ONLINE_ORDER_QUOTATION_PATH;
  if (quotationPage)
    return (
      <OnlineOrderQuotationView
        client={client}
        orderId={orderId}
        businessName={businessName}
        backHref={preview ? "/preview/online-orders" : "/app/home/vouchers/online_orders"}
        convertHref={
          (preview
            ? "/preview/online-orders/quotation/create"
            : "/app/home/vouchers/quotation/create") +
          "/" +
          orderId
        }
        conversion={conversion}
        historyPage={historyPage}
      />
    );
  return (
    <OnlineOrdersView
      key={userId + businessId + settingsPage + location.pathname}
      client={client}
      canWrite
      settingsPage={settingsPage || location.pathname.endsWith("/general-settings")}
      basePath={preview ? "/preview/online-orders" : undefined}
      onOpenOrder={(order) => {
        void navigate(quotationBase + "/" + order.id);
      }}
    />
  );
}
