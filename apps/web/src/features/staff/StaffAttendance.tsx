import { LoadingSpinner, StaffAttendanceView } from "@pos/ui";
import { useAuth } from "../auth/AuthProvider.tsx";
import { readBusiness, sessionController } from "../auth/session.ts";

export default function StaffAttendance() {
  const { userId, businessId } = useAuth().context ?? {};
  if (!userId || !businessId) return <LoadingSpinner label="Loading business" />;

  const scope = `${userId}:${businessId}`;
  return (
    <StaffAttendanceView
      key={scope}
      integration={{
        scope,
        read: (work) => readBusiness({ userId, businessId }, (api) => work(api.staff)),
        write: (work) => sessionController.withBusiness(userId, businessId, (api) => work(api.staff)),
      }}
    />
  );
}
