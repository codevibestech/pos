import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleX, FilePenLine, Landmark, PenLine, QrCode } from 'lucide-react';
import { INVOICE_SIGNATURE_IMAGE_POLICY, type BankAccount, type QuotationDraft } from '@pos/contracts';
import { Button, IconButton } from '../../components/Button.tsx';
import { ContentSkeleton } from '../../components/AsyncState.tsx';
import { FilePicker } from '../../components/FilePicker.tsx';
import { FormInput, FormTextarea } from '../../components/FormControls.tsx';
import { Modal } from '../../components/Modal.tsx';
import { useImagePreview } from '../../hooks/useImagePreview.ts';
import { useUIAction } from '../../hooks/useUIAction.ts';
import { workspaceReadPolicy } from '../readPolicy.ts';
import { workspaceButton, workspaceField } from '../workspaceControls.ts';
import { voucherLinkButton } from './VoucherPricingFields.tsx';
import './invoice-item-picker.css';

export type VoucherBankActions = {
  scope: string;
  list: () => Promise<BankAccount[]>;
  /** Loads the QR image. Without it the picked account's UPI ID is shown and no image is attached. */
  loadQr?: (id: string) => Promise<NonNullable<QuotationDraft['paymentQr']>>;
};

type VoucherAssets = Partial<Pick<QuotationDraft, 'bankDisplay' | 'paymentQr' | 'signature'>>;
type DocumentFields = VoucherAssets & Pick<QuotationDraft, 'notes' | 'terms'>;
type LockedOption = 'terms' | 'bank' | 'qr' | 'signature';

const row = 'flex min-h-12 items-center justify-between gap-2 border-b border-border px-3';

function RemoveOption({ label, onClick }: { label: string; onClick: () => void }) {
  return <IconButton type="button" className="cursor-pointer text-ink-muted hover:text-danger" title={label} aria-label={label} onClick={onClick}><CircleX size={16} /></IconButton>;
}

/**
 * The footer's left column: Notes, Terms, Bank, QR and Signature as rows.
 * `locked` shows an option disabled, with the reason as its tooltip; `accounts` omitted hides Bank and QR.
 */
export function VoucherDocumentOptions({ notes, terms, assets, accounts, change, locked = {}, notesMaxLength = 1500, children }: {
  notes: string; terms: string; assets: VoucherAssets; accounts?: VoucherBankActions | undefined;
  change: (patch: Partial<DocumentFields>) => void;
  locked?: Partial<Record<LockedOption, string>>;
  notesMaxLength?: number;
  children?: ReactNode;
}) {
  const [notesOpen, setNotesOpen] = useState(Boolean(notes));
  const [termsOpen, setTermsOpen] = useState(Boolean(terms));
  const [picker, setPicker] = useState<'bank' | 'qr' | null>(null);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const selection = useUIAction();
  const image = useImagePreview(INVOICE_SIGNATURE_IMAGE_POLICY);
  const banks = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-bank-accounts', accounts?.scope], enabled: Boolean(accounts && picker), queryFn: () => accounts!.list(), retry: false });
  const option = (label: string, icon: ReactNode, onClick: () => void, reason?: string, remove?: readonly [label: string, onClick: () => void]) => <div className={row}>
    <Button type="button" className={voucherLinkButton + ' py-2'} disabled={Boolean(reason)} title={reason} onClick={onClick}>{icon}{label}</Button>
    {remove && <RemoveOption label={remove[0]} onClick={remove[1]} />}
  </div>;
  return <>
    {([['notes', 'Notes', notes, notesOpen, setNotesOpen, notesMaxLength], ['terms', 'Terms & Conditions', terms, termsOpen, setTermsOpen, 4000]] as const).map(([key, label, value, open, setOpen, maxLength]) =>
      open && !(key === 'terms' && locked.terms) ? <div key={key} className="grid gap-2 border-b border-border p-3">
        <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">{label}
          <RemoveOption label={'Remove ' + label} onClick={() => { change({ [key]: '' }); setOpen(false); }} />
        </div>
        <FormTextarea className={workspaceField + ' w-full resize-y py-2'} aria-label={label} maxLength={maxLength} rows={3} value={value}
          placeholder={'Enter your ' + label.toLowerCase()} onChange={event => change({ [key]: event.target.value })} />
      </div> : <div key={key}>{option('Add ' + label, <FilePenLine size={17} />, () => setOpen(true), key === 'terms' ? locked.terms : undefined)}</div>)}
    {(accounts || locked.bank) && option(assets.bankDisplay?.name ?? 'Add Bank Account', <Landmark size={17} />, () => setPicker('bank'), locked.bank,
      assets.bankDisplay ? ['Remove bank account', () => change({ bankDisplay: null })] : undefined)}
    {(accounts || locked.qr) && option(assets.paymentQr?.upiId ?? 'Add Payment QR', <QrCode size={17} />, () => setPicker('qr'), locked.qr,
      assets.paymentQr ? ['Remove payment QR', () => change({ paymentQr: null })] : undefined)}
    {option(assets.signature ? 'Change Signature' : 'Add Signature', <PenLine size={17} />, () => setSignatureOpen(true), locked.signature,
      assets.signature ? ['Remove signature', () => change({ signature: null })] : undefined)}
    {children && <div className="grid gap-3 p-3">{children}</div>}
    {accounts && picker && <VoucherAccountPicker key={picker} kind={picker} accounts={banks.data ?? []}
      loading={banks.isPending && !banks.isPaused} failed={banks.isError || banks.isPaused} retry={() => { void banks.refetch(); }}
      selectedId={picker === 'bank' ? assets.bankDisplay?.id : assets.paymentQr?.bankAccountId} pending={selection.pending}
      onClose={() => { if (!selection.pending) setPicker(null); }} onSave={account => { void selection.run(async () => {
        if (picker === 'bank') {
          if (!account.details) return false;
          change({ bankDisplay: { ...account.details, id: account.id, name: account.name } });
        } else {
          const qr = accounts.loadQr ? await accounts.loadQr(account.id) : { bankAccountId: account.id, upiId: account.upiId ?? '', svg: '' };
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

export function VoucherAccountPicker({ kind, accounts, loading, failed, retry, selectedId, onClose, onSave, pending = false }: {
  kind: 'bank' | 'qr'; accounts: BankAccount[]; loading: boolean; failed: boolean; retry: () => void; selectedId: string | undefined
  onClose: () => void; onSave: (account: BankAccount) => void
  pending?: boolean
}) {
  const title = kind === 'bank' ? 'Select Bank Account' : 'Select Payment QR Code';
  const eligible = accounts.filter(account => !account.archivedAt && (kind === 'bank' ? account.details : account.upiId));
  const [selection, setSelection] = useState(selectedId);
  const selected = eligible.find(account => account.id === selection) ?? eligible[0];
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'F7') return;
      event.preventDefault();
      if (selected && !failed && !pending) onSave(selected);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [selected, failed, pending, onSave]);
  return <Modal title={title} onClose={onClose} className="invoice-picker">
    <div className="max-h-72 overflow-y-auto text-sm">
      {loading ? <ContentSkeleton label="Loading accounts" cards={1} /> : failed ? <p className="p-4">Could not load accounts. <Button type="button" className={voucherLinkButton} onClick={retry}>Retry</Button></p>
        : !eligible.length ? <p className="p-4">{kind === 'bank' ? 'No active accounts with bank details.' : 'No active accounts with a UPI ID.'}</p> : eligible.map(account => <label key={account.id} className={'flex cursor-pointer items-center gap-3 border-b border-border p-4 ' + (selected?.id === account.id ? 'bg-primary/5' : '')}>
          <Landmark size={20} className="text-ink-muted" />
          <span className="flex-1">{account.name}<small className="mt-1 block text-ink-muted">{kind === 'bank' ? `Acc: ${account.details?.accountNumber} · IFSC: ${account.details?.ifsc}` : `UPI ID: ${account.upiId}`}</small></span>
          <FormInput type="radio" name="invoice-account" checked={selected?.id === account.id} onChange={() => setSelection(account.id)} />
        </label>)}
    </div>
    <div className="border-y border-border bg-bg px-4 py-2 text-xs text-ink-muted">Keyboard shortcuts · Save <kbd>F7</kbd> · Move between focused accounts <kbd>↑</kbd> <kbd>↓</kbd></div>
    <footer className="invoice-picker-footer">
      <Button type="button" className={workspaceButton + ' cursor-pointer hover:bg-bg'} onClick={onClose}>Cancel [ESC]</Button>
      <Button type="button" className={workspaceButton + ' enabled:cursor-pointer border-transparent bg-primary font-semibold text-white enabled:hover:bg-primary-hover'} pending={pending} disabled={!selected || failed} onClick={() => { if (selected) onSave(selected); }}>Save [F7]</Button>
    </footer>
  </Modal>;
}
