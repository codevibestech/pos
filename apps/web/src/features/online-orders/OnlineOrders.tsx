import { workspaceReadPolicy } from "@pos/ui/query-policy";
import { useQuery } from "@tanstack/react-query";
import { readBusiness, sessionController } from "../auth/session.ts";
import { executeOnlineOrderAttempt, readOnlineOrderAttempt } from "./onlineOrderRecovery.ts";
import { lazy, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button,
  WorkspaceTitle,
  OnlineOrdersView,
  ContentSkeleton,
  createLiveMerchantOrders,
  useUIAction,
  type OnlineOrdersIntegration,
} from "@pos/ui";
import { ONLINE_ORDER_QUOTATION_PATH } from "@pos/contracts";
import { useAuth } from "../auth/AuthProvider.tsx";
import { createMerchantOrdersPreview } from "./onlineOrdersPreview.ts";

const LiveOnlineConversion = lazy(() => import("./LiveOnlineConversion.tsx"));
const OnlineOrderQuotation = lazy(() => import("./OnlineOrderQuotation.tsx"));

export default function OnlineOrders(props: {
  settingsPage?: boolean;
  quotationPage?: boolean;
  conversion?: boolean;
  historyPage?: boolean;
}) {
  const { context } = useAuth();
  const preview = useLocation().pathname.startsWith("/preview/");
  return (
    <ScopedOnlineOrders
      key={preview + ":" + context?.userId + ":" + context?.businessId}
      {...props}
    />
  );
}
function ScopedOnlineOrders({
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
  const isSettings = settingsPage || location.pathname.endsWith("/general-settings");
  const userId = context?.userId ?? "demo",
    businessId = context?.businessId ?? "demo";
  const businessName =
    session?.businesses.find((business) => business.id === businessId)?.name ??
    "BALAJI POS ( BARELLY)";
  const previewName = preview ? businessName : "";
  const [pending, setPending] = useState(() => {
    try {
      return { attempt: preview ? null : readOnlineOrderAttempt(userId, businessId), error: "" };
    } catch {
      return {
        attempt: null,
        error: "Could not read pending online-store recovery. Keep browser data intact.",
      };
    }
  });
  const profile = useQuery({
    ...workspaceReadPolicy,
    queryKey: ["online-store-business", userId, businessId],
    enabled: !preview && !conversion && Boolean(context?.businessId) && (isSettings || quotationPage)
      && !pending.attempt && !pending.error,
    queryFn: () => readBusiness({ userId, businessId }, (api) => api.businesses.current()),
  });
  const businessPhone = profile.data?.business.phone ?? null;
  const settingsPhone = isSettings ? businessPhone : null;
  const recovery = useUIAction();
  const client = useMemo<OnlineOrdersIntegration>(() => {
    if (preview)
      return {
        ...createMerchantOrdersPreview(businessId, previewName),
        storeBase: "/preview/store/",
      };
    return createLiveMerchantOrders(
      (work) => readBusiness({ userId, businessId }, work),
      (work) => sessionController.withBusiness(userId, businessId, work),
      userId + ":" + businessId,
      settingsPhone,
      {
        settings: async (input) => {
          const result = await executeOnlineOrderAttempt(userId, businessId, {
            kind: "settings",
            input,
          });
          return result;
        },
        cancel: async (id, input) => {
          await executeOnlineOrderAttempt(userId, businessId, { kind: "cancel", id, input });
        },
      },
    );
  }, [preview, userId, businessId, previewName, settingsPhone]);
  if (!preview && (pending.attempt || pending.error))
    return (
      <section className="oo-panel">
        <WorkspaceTitle>Recover online-store action</WorkspaceTitle>
        <p>
          {pending.error ||
            "An earlier action has an unconfirmed result. Retry the original request."}
        </p>
        {pending.attempt && (
          <Button
            disabled={recovery.pending}
            onClick={() =>
              void recovery.run(async () => {
                await executeOnlineOrderAttempt(userId, businessId, pending.attempt!);
                setPending({ attempt: null, error: "" });
                window.location.reload();
              }, pending.attempt!)
            }
          >
            Retry original action
          </Button>
        )}
      </section>
    );
  if (isSettings && !preview && !profile.data) {
    const unavailable = profile.isError || profile.isPaused;
    return (
      <section className="oo-panel">
        {unavailable ? <p role="alert">Could not load the business phone for store settings.</p> : <ContentSkeleton label="Loading store settings" />}
        {unavailable && <Button onClick={() => void profile.refetch()}>Retry</Button>}
      </section>
    );
  }
  if (conversion && !preview) return <LiveOnlineConversion orderId={orderId} />;
  const quotationBase = preview
    ? "/preview/online-orders/quotation/view"
    : ONLINE_ORDER_QUOTATION_PATH;
  if (quotationPage)
    return (
      <OnlineOrderQuotation
        client={client}
        canWrite={preview || context?.role === "owner"}
        preview={preview}
        orderId={orderId}
        businessName={businessName}
        businessPhone={businessPhone}
        conversion={conversion}
        historyPage={historyPage}
      />
    );
  return (
    <OnlineOrdersView
      key={userId + businessId + location.pathname}
      client={client}
      canWrite={preview || context?.role === "owner"}
      settingsPage={isSettings}
      basePath={preview ? "/preview/online-orders" : undefined}
      onOpenOrder={(order) => {
        void navigate(quotationBase + "/" + order.id);
      }}
    />
  );
}
