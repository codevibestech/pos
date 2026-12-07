import { createContext, useContext, useState, type ReactNode } from 'react';
import { usePreviewWorkspace, type WorkspaceUIAdapter } from '@pos/ui';
import { createQuotationDemo } from './quotationDemo.ts';

const DemoContext = createContext<{ demo: ReturnType<typeof createQuotationDemo>; partyWorkspace: WorkspaceUIAdapter } | null>(null);

export function QuotationDemoProvider({ children }: { children: ReactNode }) {
  const [demo] = useState(createQuotationDemo);
  const partyWorkspace = usePreviewWorkspace(null, { emptyParties: true });
  return <DemoContext.Provider value={{ demo, partyWorkspace }}>{children}</DemoContext.Provider>;
}

export function useQuotationDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error('Quotation demo workspace is unavailable.');
  return context;
}
