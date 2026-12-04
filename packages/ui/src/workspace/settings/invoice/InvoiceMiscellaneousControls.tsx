import { Button } from "../../../components/Button.tsx";
import { useState } from 'react'
import { PREVIEW_INVOICE_DOCUMENT_TYPES, type PreviewInvoiceDocumentType, type InvoiceDesignerSettings } from '@pos/contracts'
import { Link } from 'react-router-dom'
import { FilePicker } from '../../../components/FilePicker.tsx'
import { useWorkspaceUI } from '../../useWorkspaceUI.ts'
import { InvoiceAssetSelect } from './InvoiceAssetSelect.tsx'
import { InvoiceBankAccountDialog } from './InvoicePaymentDialogs.tsx'
import { toast } from '../../../store/toastStore.ts'
import { useInvoiceMiscActions } from './InvoiceMiscContext.ts'
import { FormInput, FormSelect, FormTextarea } from '../../../components/FormControls.tsx'

export function InvoiceMiscellaneousControls({ draft, change, errors }: { draft: InvoiceDesignerSettings; change: (value: InvoiceDesignerSettings) => void; errors: Record<string, string> }) {
  const adapter = useWorkspaceUI()
  const actions = useInvoiceMiscActions()
  const [bankOpen, setBankOpen] = useState(false)
  const [documentType, setDocumentType] = useState<PreviewInvoiceDocumentType>('sales')
  const terms = documentType === 'sales' ? draft.terms : draft.documentTerms[documentType] ?? ''
  const signatureImage = draft.signatureSource === 'business' ? adapter.saved?.images.signature : draft.signatureImage
  const termsError = errors[documentType === 'sales' ? 'terms' : `documentTerms.${documentType}`]
  return <div className="invoice-miscellaneous-controls">
    <div className="invoice-misc-section">
      <InvoiceAssetSelect label="Bank Account" placeholder="Select Account" value={draft.bankAccountId} options={adapter.invoiceBankAccounts.map((account) => ({ id: account.id, label: account.number ? `${account.name} (${account.number})` : account.name }))} onChange={(bankAccountId) => change({ ...draft, bankAccountId })} createLabel="Create Bank Account" onCreate={() => setBankOpen(true)} />
      <InvoiceAssetSelect label="Payment QR" placeholder="Select Payment QR" value={draft.paymentQrId} options={adapter.invoicePaymentQrs.map((qr) => ({ id: qr.id, label: `${qr.label} (${qr.upi})` }))} onChange={(paymentQrId) => change({ ...draft, paymentQrId })} createLabel="Add New Payment QR" onCreate={() => toast.warning('To add new Payment QR, you must add a new bank account with a UPI ID.')} />
    </div>
    <div className="invoice-misc-section"><label><span className="outlined-field-caption">Terms and Conditions</span><FormSelect aria-label="Terms document type" value={documentType} onChange={(event) => setDocumentType(event.target.value as PreviewInvoiceDocumentType)}>{PREVIEW_INVOICE_DOCUMENT_TYPES.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}</FormSelect></label>
      <label className="invoice-sr-only" htmlFor="invoice-document-terms">Terms for {PREVIEW_INVOICE_DOCUMENT_TYPES.find((type) => type.id === documentType)?.label}</label>
      <FormTextarea id="invoice-document-terms" name={documentType === 'sales' ? 'terms' : `documentTerms.${documentType}`} maxLength={2000} rows={3} placeholder="Terms and Conditions" value={terms} aria-invalid={Boolean(termsError)} onChange={(event) => change(documentType === 'sales' ? { ...draft, terms: event.target.value } : { ...draft, documentTerms: { ...draft.documentTerms, [documentType]: event.target.value } })} />
      {termsError && <small className="invoice-error">{termsError}</small>}
      <Button type="button" className="invoice-terms-save" disabled={!actions.dirty || actions.signaturePending} onClick={() => void actions.save()}>Save</Button>
      <p className="invoice-help">Save applies all current invoice-setting changes. Each document keeps its own terms; the preview shows a sales invoice.</p>
    </div>
    <div className="invoice-misc-section"><label><span className="outlined-field-caption">Signature</span><FormSelect value={draft.signatureSource} onChange={(event) => { actions.cancelSignature(); change({ ...draft, signatureSource: event.target.value as InvoiceDesignerSettings['signatureSource'] }) }}><option value="upload">Upload from Desktop</option><option value="business">Use Business Signature</option></FormSelect></label>
      {draft.signatureSource === 'upload' && <>
        <FilePicker className="invoice-signature-file" accept="image/png,image/jpeg" aria-label="Signature image" onFileChange={actions.readSignature}>
          {(open) => <Button type="button" className="invoice-upload-signature" onClick={open}>Choose an Image</Button>}
        </FilePicker>
        <p className="invoice-help">PNG, JPEG supported, up to 3 MB and dimensions over 300 × 300.</p>
      </>}
      {draft.signatureSource === 'business' && <p className="invoice-help">Uses the signature from <Link to="/app/settings/company">Business Settings</Link>. Choose Upload from Desktop for a template-specific image.</p>}
      {actions.signaturePending && <p role="status">Reading signature…</p>}{signatureImage && <div className="invoice-signature-asset"><img src={signatureImage} alt="Selected signature" />{draft.signatureSource === 'upload' && <Button type="button" onClick={() => { actions.cancelSignature(); change({ ...draft, signatureImage: null }) }}>Remove image</Button>}</div>}
      {actions.signatureError && <p role="alert" className="invoice-error">{actions.signatureError}</p>}
      <label className="invoice-check"><FormInput type="checkbox" checked={draft.signature} onChange={(event) => change({ ...draft, signature: event.target.checked })} />Show signature on invoice</label>
    </div>
    {bankOpen && <InvoiceBankAccountDialog onClose={() => setBankOpen(false)} onCreated={(bankAccountId) => change({ ...draft, bankAccountId })} />}
  </div>
}
