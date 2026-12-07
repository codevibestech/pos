import { useId, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Clipboard, Download, Printer, Share2 } from 'lucide-react';
import { ActionMenu } from '../../components/ActionMenu.tsx';
import { Button } from '../../components/Button.tsx';
import { useUIAction } from '../../hooks/useUIAction.ts';
import { toast } from '../../store/toastStore.ts';

export function VoucherDocumentActions({ title, filename, preview, share, printContent, thermal, children }: {
  title: string;
  filename: string;
  preview: RefObject<HTMLElement | null>;
  share?: { name: string; text: () => string; copied: string } | undefined;
  printContent: ReactNode;
  thermal?: boolean;
  children?: ReactNode;
}) {
  const printId = useId();
  const shareAction = useUIAction();
  const download = useUIAction();
  const print = (mode: 'standard' | 'thermal') => {
    const output = document.getElementById(printId);
    if (!output) return;
    output.dataset.printMode = mode;
    window.print();
  };
  return <>
    <div className="quote-toolbar quote-detail-actions">
      <Button type="button" variant="neutral" pending={download.pending} onClick={() => { void download.run(async () => {
        if (!preview.current) throw new Error('Open the document preview before downloading.');
        const { downloadDocumentPdf } = await import('../../components/downloadDocumentPdf.ts');
        await downloadDocumentPdf(preview.current, title, filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-'));
      }); }}><Download size={15} />Download PDF</Button>
      <div className={thermal ? 'quote-print-actions' : undefined}>
        <Button type="button" variant="neutral" onClick={() => print('standard')}><Printer size={15} />Print PDF</Button>
        {thermal && <ActionMenu label="Other print options" triggerClassName="pos-action-button pos-action-button--neutral" trigger={<ChevronDown size={14} />}
          actions={[{ label: 'Print Thermal (80 mm)', onClick: () => print('thermal') }]} />}
      </div>
      {share && <ActionMenu label={'Share ' + share.name} pending={shareAction.pending} triggerClassName="pos-action-button pos-action-button--neutral"
        trigger={<><Share2 size={15} />Share <ChevronDown size={14} /></>} actions={[
          { label: 'Copy ' + share.name + ' text', icon: <Clipboard size={14} />, onClick: () => { void shareAction.run(async () => {
            await navigator.clipboard.writeText(share.text());
            toast.success(share.copied);
          }); } },
          ...(typeof navigator.share === 'function' ? [{ label: 'Share via device', onClick: () => { void shareAction.run(async () => {
            try { await navigator.share({ title, text: share.text() }); }
            catch (failure) { if (!(failure instanceof DOMException && failure.name === 'AbortError')) throw failure; }
          }); } }] : []),
        ]} />}
      {children}
    </div>
    {createPortal(<div id={printId} className="quotation-print-portal" data-print-mode="standard">{printContent}</div>, document.body)}
  </>;
}

