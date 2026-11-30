import { CashBankView } from "@pos/ui";
import { useAuth } from "../platform/AuthProvider";

export default function CashBank() {
  const auth = useAuth();
  return <CashBankView key={`${auth.context?.userId}:${auth.context?.businessId}`} />;
}
