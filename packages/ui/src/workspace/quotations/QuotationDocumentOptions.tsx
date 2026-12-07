import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FilePenLine, Landmark, QrCode, X } from 'lucide-react';
import { INVOICE_SIGNATURE_IMAGE_POLICY, type BankAccount, type QuotationDraft } from '@pos/contracts';
import { Button, IconButton } from '../../components/Button.tsx';
import { FilePicker } from '../../components/FilePicker.tsx';
import { FormTextarea } from '../../components/FormControls.tsx';
import { Modal } from '../../components/Modal.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { useImagePreview } from '../../hooks/useImagePreview.ts';
import { useUIAction } from '../../hooks/useUIAction.ts';
import { workspaceReadPolicy } from '../readPolicy.ts';
import { VoucherAccountPicker } from '../sales/InvoiceFooterFields.tsx';

export type QuotationBankActions = {
  scope: string;
  list: () => Promise<BankAccount[]>;
  loadQr: (id: string) => Promise<NonNullable<QuotationDraft['paymentQr']>>;
};

type VoucherAssets = Pick<QuotationDraft, 'bankDisplay' | 'paymentQr' | 'signature'>;
type DocumentFields = VoucherAssets & Pick<QuotationDraft, 'notes' | 'terms'>;

export function QuotationDocumentOptions({ notes, terms, assets, accounts, change }: {
  notes: string; terms: string; assets: VoucherAssets; accounts?: QuotationBankActions | undefined;
  change: (patch: Partial<DocumentFields>) => void;
}) {
  const [notesOpen, setNotesOpen] = useState(Boolean(notes));
  const [termsOpen, setTermsOpen] = useState(Boolean(terms));
  const [picker, setPicker] = useState<'bank' | 'qr' | null>(null);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const selection = useUIAction();
  const image = useImagePreview(INVOICE_SIGNATURE_IMAGE_POLICY);
  const banks = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-bank-accounts', accounts?.scope], enabled: Boolean(accounts && picker), queryFn: () => accounts!.list(), retry: false });
  const removeButton = (label: string, onClick: () => void) =>
    <IconButton type="button" variant="neutral" title={label} aria-label={label} onClick={onClick}><X size={14} /></IconButton>;
  return <>
    {([['notes', 'Notes', notes, notesOpen, setNotesOpen, 1500], ['terms', 'Terms & Conditions', terms, termsOpen, setTermsOpen, 4000]] as const).map(([key, label, value, open, setOpen, maxLength]) =>
      <div key={key} className="quote-document-option">
        {open ? <>
          <OutlinedField label={label}><FormTextarea className="quote-field" maxLength={maxLength} rows={3} value={value}
            onChange={event => change({ [key]: event.target.value })} /></OutlinedField>
          {removeButton('Remove ' + label, () => { change({ [key]: '' }); setOpen(false); })}
        </> : <Button type="button" variant="neutral" onClick={() => setOpen(true)}><FilePenLine size={15} />Add {label}</Button>}
      </div>)}
    {accounts && <><div className="quote-document-option">
      <Button type="button" variant="neutral" onClick={() => setPicker('bank')}><Landmark size={15} />{assets.bankDisplay?.name ?? 'Add Bank Account'}</Button>
      {assets.bankDisplay && removeButton('Remove bank account', () => change({ bankDisplay: null }))}
    </div>
    <div className="quote-document-option">
      <Button type="button" variant="neutral" onClick={() => setPicker('qr')}><QrCode size={15} />{assets.paymentQr?.upiId ?? 'Add Payment QR'}</Button>
      {assets.paymentQr && removeButton('Remove payment QR', () => change({ paymentQr: null }))}
    </div></>}
    <div className="quote-document-option">
      <Button type="button" variant="neutral" onClick={() => setSignatureOpen(true)}>{assets.signature ? 'Change Signature' : 'Add Signature'}</Button>
      {assets.signature && removeButton('Remove signature', () => change({ signature: null }))}
    </div>
    {accounts && picker && <VoucherAccountPicker key={picker} kind={picker} accounts={banks.data ?? []}
      loading={banks.isPending && !banks.isPaused} failed={banks.isError || banks.isPaused} retry={() => { void banks.refetch(); }}
      selectedId={picker === 'bank' ? assets.bankDisplay?.id : assets.paymentQr?.bankAccountId} pending={selection.pending}
      onClose={() => { if (!selection.pending) setPicker(null); }} onSave={account => { void selection.run(async () => {
        if (picker === 'bank') {
          if (!account.details) return false;
          change({ bankDisplay: { ...account.details, id: account.id, name: account.name } });
        } else {
          const qr = await accounts.loadQr(account.id);
          change({ paymentQr: { bankAccountId: qr.bankAccountId, upiId: qr.upiId, svg: qr.svg } });
        }
        setPicker(null);
        return true;
      }); }} />}
    {signatureOpen && <Modal title="Signature" onClose={() => { image.cancel(); setSignatureOpen(false); }}>
      <div className="pos-modal-content justify-items-start text-sm">
        <FilePicker aria-label="Signature image file" className="sr-only" accept={INVOICE_SIGNATURE_IMAGE_POLICY.types.join(',')}
          tabIndex={-1} onFileChange={file => image.read(file, dataUrl => {
            change({ signature: { kind: 'image', dataUrl } });
            setSignatureOpen(false);
          })}>
          {open => <Button type="button" variant="neutral" pending={image.pending} onClick={open}>Choose Signature Image</Button>}
        </FilePicker>
        <p className="text-xs text-ink-muted">PNG or JPEG, up to 3 MB and at least 301 × 301 pixels. Stored for this demo session.</p>
        {image.error && <p role="alert" className="quote-error">{image.error}</p>}
        <Button type="button" variant="neutral" disabled={image.pending} onClick={() => {
          change({ signature: { kind: 'empty' } });
          setSignatureOpen(false);
        }}>Show Empty Signature Box</Button>
      </div>
    </Modal>}
  </>;
}
