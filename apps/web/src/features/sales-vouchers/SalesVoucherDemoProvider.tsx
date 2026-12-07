import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQuotationDemo } from '../quotations/QuotationDemoProvider.tsx';
import { createSalesVoucherDemo } from './voucherDemo.ts';

const context = createContext<ReturnType<typeof createSalesVoucherDemo> | null>(null);

export function SalesVoucherDemoProvider({ children }: { children: ReactNode }) {
  const { demo } = useQuotationDemo();
  const [vouchers] = useState(() => createSalesVoucherDemo(demo));
  return <context.Provider value={vouchers}>{children}</context.Provider>;
}

export function useSalesVoucherDemo() {
  const demo = useContext(context);
  if (!demo) throw new Error('Sales voucher demo workspace is unavailable.');
  return demo;
}

