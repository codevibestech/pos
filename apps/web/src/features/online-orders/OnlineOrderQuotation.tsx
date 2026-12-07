import { OnlineOrderQuotationView, type OnlineOrdersIntegration } from "@pos/ui";

export default function OnlineOrderQuotation({
  client, canWrite, preview, orderId, businessName, businessPhone, conversion, historyPage,
}: {
  client: OnlineOrdersIntegration;
  canWrite: boolean;
  preview: boolean;
  orderId: string;
  businessName: string;
  businessPhone: string | null;
  conversion: boolean;
  historyPage: boolean;
}) {
  const backHref = preview ? "/preview/online-orders" : "/app/home/vouchers/online_orders";
  const convertBase = preview ? "/preview/online-orders/quotation/create" : "/app/home/vouchers/quotation/create";
  return <OnlineOrderQuotationView
    client={client}
    canWrite={canWrite}
    orderId={orderId}
    businessName={businessName}
    businessPhone={preview ? undefined : businessPhone}
    backHref={backHref}
    convertHref={convertBase + "/" + orderId}
    conversion={conversion}
    historyPage={historyPage}
  />;
}
