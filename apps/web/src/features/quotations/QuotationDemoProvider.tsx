import type { ReactNode } from 'react';
import { QuotationDemoProvider as SharedProvider } from '@pos/ui/workspace-demos';
import { useAuth } from '../auth/AuthProvider.tsx';
import { readBusiness } from '../auth/session.ts';
export { useQuotationDemo } from '@pos/ui/workspace-demos';
function WebQuotationDemoProvider({ children }: { children: ReactNode }) {
  const { context } = useAuth();
  const scope = context?.businessId ? { userId: context.userId, businessId: context.businessId } : null;
  return <SharedProvider accounts={scope ? {
    scope: scope.userId + ':' + scope.businessId,
    list: () => readBusiness(scope, async api => (await api.bankAccounts.list()).bankAccounts),
    loadQr: id => readBusiness(scope, async api => (await api.bankAccounts.paymentQr(id)).paymentQr),
  } : undefined}>{children}</SharedProvider>;
}

export { WebQuotationDemoProvider as QuotationDemoProvider };
