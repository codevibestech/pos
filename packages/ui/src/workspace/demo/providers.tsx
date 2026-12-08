import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import { usePreviewWorkspace } from '../usePreviewWorkspace.ts';
import { QuotationEditor } from '../quotations/QuotationEditor.tsx';
import { createQuotationDemo } from './quotationDemo.ts';
import { createSalesVoucherDemo } from './voucherDemo.ts';

type Accounts = ComponentProps<typeof QuotationEditor>['accounts'];
type DemoWorkspace = { demo: ReturnType<typeof createQuotationDemo>; partyWorkspace: ReturnType<typeof usePreviewWorkspace>; accounts: Accounts };
const QuotationContext = createContext<DemoWorkspace | null>(null);
const VoucherContext = createContext<ReturnType<typeof createSalesVoucherDemo> | null>(null);
export function QuotationDemoProvider({ children, accounts }: { children: ReactNode; accounts?: Accounts }) {
  const [demo] = useState(createQuotationDemo);
  const partyWorkspace = usePreviewWorkspace(null, { emptyParties: true });
  return <QuotationContext.Provider value={{ demo, partyWorkspace, accounts }}>{children}</QuotationContext.Provider>;
}
export function useQuotationDemo() {
  const value = useContext(QuotationContext);
  if (!value) throw new Error('Quotation demo workspace is unavailable.');
  return value;
}
export function SalesVoucherDemoProvider({ children }: { children: ReactNode }) {
  const { demo } = useQuotationDemo();
  const [vouchers] = useState(() => createSalesVoucherDemo(demo));
  return <VoucherContext.Provider value={vouchers}>{children}</VoucherContext.Provider>;
}
export function useSalesVoucherDemo() {
  const value = useContext(VoucherContext);
  if (!value) throw new Error('Sales voucher demo workspace is unavailable.');
  return value;
}
