import { WorkspaceTable } from "../../../components/WorkspaceTable.tsx";
import type { CSSProperties } from 'react'
import { formatINR } from '@pos/domain'
import type { InvoiceSettingField, InvoiceDesignerSettings, InvoiceSettingsSection } from '@pos/contracts'
import type { SettingsPreview } from '../../types.ts'
import { sampleInvoiceTotals as totals, sampleItemRows, sampleAmountWords } from './previewData.ts'
import { useWorkspaceUI } from '../../useWorkspaceUI.ts'

function fieldStyle(field: InvoiceSettingField): CSSProperties | undefined {
  return field.style ? { fontSize: `calc(${Number.isFinite(field.style.size) ? field.style.size : 10} * var(--invoice-pt))`, fontWeight: field.style.bold ? 700 : 400, color: field.style.color, textAlign: field.style.align } : undefined
}
export function InvoicePreview({ draft, business, selected }: { draft: InvoiceDesignerSettings; business: SettingsPreview; selected: InvoiceSettingsSection }) {
  const adapter = useWorkspaceUI()
  const bank = adapter.invoiceBankAccounts.find((account) => account.id === draft.bankAccountId)
  const qr = adapter.invoicePaymentQrs.find((asset) => asset.id === draft.paymentQrId)
  const signature = draft.signatureSource === 'upload' ? draft.signatureImage : business.images.signature
  const columns = draft.fields.filter((f) => f.section === 'items' && f.visible)
  const values: Record<string, string> = {
    'business.company': business.draft.name, 'business.phone': business.draft.phone, 'business.address': business.draft.address || '18 Market Road, Bengaluru, Karnataka 560001',
    'business.email': business.draft.email || 'hello@example.test', 'business.gstin': business.draft.gstin || 'Not supplied', 'business.pan': business.draft.pan || 'Not supplied', 'business.slogan': draft.slogan,
    'business.extra': business.details.map((detail) => `${detail.label}: ${detail.value}`).join('\n'),
    'invoice.title': '', 'invoice.copy': '', 'invoice.number': 'DEMO/2026/001', 'invoice.date': '03 Nov 2026', 'invoice.due': '03 Dec 2026', 'invoice.time': '10:30 AM IST',
    'invoice.po': 'PO-DEMO-014', 'invoice.eway': 'Not supplied', 'invoice.vehicle': 'Not supplied',
    'party.name': 'Sample Retail Store', 'party.address': '24 Station Road\nBengaluru, Karnataka 560002', 'party.phone': 'Not supplied', 'party.gstin': 'Not supplied',
    'party.ship': '24 Station Road, Bengaluru', 'party.balance': formatINR(250000),
    'miscellaneous.notes': 'Sample invoice for layout preview only.', 'miscellaneous.taxable': formatINR(totals.taxablePaise),
    'miscellaneous.cgst': formatINR(totals.cgstPaise), 'miscellaneous.sgst': formatINR(totals.sgstPaise), 'miscellaneous.grand': formatINR(totals.totalPaise),
    'miscellaneous.received': formatINR(0), 'miscellaneous.due': formatINR(totals.totalPaise), 'miscellaneous.terms': draft.terms, 'miscellaneous.receiver': '________________',
    'miscellaneous.words': sampleAmountWords,
  }
  const regionAppearance: CSSProperties = { backgroundColor: draft.regionStyle.background, borderWidth: draft.regionStyle.border === 'strong' ? 2 : 1, borderColor: draft.regionStyle.border === 'none' ? undefined : draft.color }
  const region = (section: InvoiceSettingsSection) => <div style={regionAppearance} className={`invoice-preview-region ${selected === section ? 'selected' : ''}`}>
    {draft.fields.filter((f) => f.section === section && f.visible).map((field) => {
      const value = field.custom ? field.kind === 'date' ? '03 Nov 2026' : field.kind === 'number' ? '123' : 'Sample value' : values[field.id]
      if (!value && !['invoice.title', 'invoice.copy'].includes(field.id)) return null
      return <div key={field.id} style={fieldStyle(field)} className={`invoice-preview-field ${field.id.replace('.', '-')} ${field.id === 'miscellaneous.grand' ? 'invoice-grand-total' : ''}`}>
        <span>{field.label}</span>{value && <strong>{value}</strong>}
      </div>
    })}
  </div>
  return <article aria-label="A4 sample invoice" className={`invoice-paper invoice-layout-${draft.layout} invoice-density-${draft.spacing}`} style={{
    '--invoice-accent': draft.color, '--invoice-text-size': Number.isFinite(draft.textSize) ? draft.textSize : 10,
    '--margin-top': Number.isFinite(draft.margins.top) ? draft.margins.top : 0, '--margin-bottom': Number.isFinite(draft.margins.bottom) ? draft.margins.bottom : 0,
    '--margin-left': Number.isFinite(draft.margins.left) ? draft.margins.left : 0, '--margin-right': Number.isFinite(draft.margins.right) ? draft.margins.right : 0,
    fontFamily: draft.font === 'Serif' ? 'Georgia, serif' : draft.font === 'Monospace' ? 'monospace' : 'Arial, sans-serif',
  } as CSSProperties}>
    {draft.watermarkEnabled && <div className="invoice-watermark" aria-hidden="true">{draft.watermark}</div>}
    <div className="invoice-paper-content">
      {draft.headerEnabled && <div className="invoice-page-header">{draft.header}</div>}
      <div className="invoice-document-heading"><span>SAMPLE DOCUMENT</span><span>A4 · PREVIEW</span></div>
      <div className="invoice-top-blocks">
        <div>{draft.logo && business.images.logo && <img className="invoice-business-logo" src={business.images.logo} alt="Business logo" style={{ width: `calc(${draft.logoSize} * var(--invoice-mm))` }} />}{region('business')}</div>
        {region('invoice')}
      </div>
      {region('party')}
      <div style={regionAppearance} className={`invoice-preview-region invoice-table-region ${selected === 'items' ? 'selected' : ''}`}>
        <WorkspaceTable
          embedded
          columns={<colgroup>{columns.map((field) => <col key={field.id} style={{ width: `${field.width / columns.reduce((sum, f) => sum + f.width, 0) * 100}%` }} />)}</colgroup>}
          header={<tr>{columns.map((f) => <th key={f.id} style={fieldStyle(f)}>{f.label}</th>)}</tr>}
        >
          {sampleItemRows.map((row) => <tr key={row.serial}>{columns.map((field) => <td key={field.id} style={fieldStyle(field)}>{field.custom ? field.kind === 'date' ? '03 Nov 2026' : field.kind === 'number' ? '123' : 'Sample' : row[field.id.slice(6) as keyof typeof row]}{field.id === 'items.name' && draft.description && <small>{row.description}</small>}</td>)}</tr>)}
        </WorkspaceTable>
      </div>
      {region('miscellaneous')}
      {(bank || qr) && <section className="invoice-payment-instructions">{bank && <div><strong>Bank Details</strong><p>{bank.name}</p>{bank.holder && <p>Account holder: {bank.holder}</p>}{bank.number && <p>Account number: {bank.number}</p>}{bank.ifsc && <p>IFSC: {bank.ifsc}</p>}{bank.bank && <p>{bank.bank} · {bank.branch}</p>}</div>}{qr && <div><strong>{qr.label}</strong><p>UPI ID: {qr.upi}</p><small>QR rendering is not connected in this preview.</small></div>}</section>}
      {draft.signature && signature && <div className="invoice-signature"><img src={signature} alt="Authorized signature" /><p>Authorized signatory</p></div>}
      {draft.footerEnabled && <div className="invoice-page-footer">{draft.footer}<span>Sample page</span></div>}
    </div>
  </article>
}
