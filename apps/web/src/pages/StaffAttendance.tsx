import { StaffAttendanceView } from "@pos/ui";
import { useAuth } from "../platform/AuthProvider";

export default function StaffAttendance() {
  const auth = useAuth();
  return <StaffAttendanceView key={`${auth.context?.businessId}:${auth.context?.userId}`} />;
}
