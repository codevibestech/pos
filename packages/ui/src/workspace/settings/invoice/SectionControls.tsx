import { WorkspaceTable } from "../../../components/WorkspaceTable.tsx";
import { Link } from 'react-router-dom'
import { INVOICE_FONTS, type InvoiceDesignerSettings, type InvoiceSettingsSection } from '@pos/contracts'
import { InvoiceColorControls } from './InvoiceColorControls.tsx'
import { InvoiceMiscellaneousControls } from './InvoiceMiscellaneousControls.tsx'
import { FieldControls } from './FieldControls.tsx'
import { samplePriceHistory } from './previewData.ts'
import { FormInput, FormSelect } from '../../../components/FormControls.tsx'

export function SectionControls({ draft, section, change, errors, industry, showFields = true }: { draft: InvoiceDesignerSettings; section: InvoiceSettingsSection; change: (value: InvoiceDesignerSettings) => void; errors: Record<string, string>; industry: string; showFields?: boolean }) {
  const set = <K extends keyof InvoiceDesignerSettings>(key: K, value: InvoiceDesignerSettings[K]) => change({ ...draft, [key]: value })
  const check = (label: string, key: 'description' | 'priceHistory' | 'logo' | 'signature' | 'headerEnabled' | 'footerEnabled' | 'watermarkEnabled') => <label className="invoice-check"><FormInput type="checkbox" checked={draft[key]} onChange={(e) => set(key, e.target.checked)} />{label}</label>
  const text = (label: string, key: 'header' | 'footer' | 'watermark' | 'slogan', max: number) => <label><span className="outlined-field-caption">{label}</span><FormInput name={key} value={draft[key]} maxLength={max} onChange={(e) => set(key, e.target.value)} /></label>
  return <>
    {section === 'style' && <>
      <div className="invoice-control-grid"><label><span className="outlined-field-caption">Font family</span><FormSelect value={draft.font} onChange={(e) => set('font', e.target.value as InvoiceDesignerSettings['font'])}>{INVOICE_FONTS.map((font) => <option key={font}>{font}</option>)}</FormSelect></label>
        <label><span className="outlined-field-caption">Text size (pt)</span><FormInput name="textSize" aria-invalid={Boolean(errors.textSize)} type="number" min={8} max={18} value={Number.isFinite(draft.textSize) ? draft.textSize : ''} onChange={(e) => set('textSize', e.target.valueAsNumber)} /></label></div>
      <InvoiceColorControls value={draft.color} onChange={(value) => set('color', value)} />
      <div className="invoice-control-grid"><label>Region background<FormInput type="color" value={draft.regionStyle.background} onChange={(e) => set('regionStyle', { ...draft.regionStyle, background: e.target.value })} /></label><label><span className="outlined-field-caption">Region borders</span><FormSelect value={draft.regionStyle.border} onChange={(e) => set('regionStyle', { ...draft.regionStyle, border: e.target.value as InvoiceDesignerSettings['regionStyle']['border'] })}><option value="none">None</option><option value="thin">Thin</option><option value="strong">Strong</option></FormSelect></label></div>
      <div className="invoice-note">Styles change presentation only. Invoice amounts always use shared domain calculations.</div>
    </>}
    {section === 'print' && <>
      <div className="invoice-note">A4 portrait · continuous screen preview. Automatic page breaks, PDF export and printer integration are not connected.</div>
      <label><span className="outlined-field-caption">Spacing</span><FormSelect value={draft.spacing} onChange={(e) => set('spacing', e.target.value as InvoiceDesignerSettings['spacing'])}><option value="compact">Compact</option><option value="medium">Medium</option><option value="comfortable">Comfortable</option></FormSelect></label>
      <h3>Page margins <small>mm</small></h3><div className="invoice-control-grid">{(['top', 'bottom', 'left', 'right'] as const).map((side) => <label key={side}><span className="outlined-field-caption">{side}</span><FormInput name={`margins.${side}`} aria-invalid={Boolean(errors[`margins.${side}`])} type="number" min={0} max={30} value={Number.isFinite(draft.margins[side]) ? draft.margins[side] : ''} onChange={(e) => set('margins', { ...draft.margins, [side]: e.target.valueAsNumber })} /></label>)}</div>
      {check('Page header', 'headerEnabled')}{draft.headerEnabled && text('Header text', 'header', 200)}
      {check('Page footer', 'footerEnabled')}{draft.footerEnabled && text('Footer text', 'footer', 200)}
      {check('Watermark', 'watermarkEnabled')}{draft.watermarkEnabled && text('Watermark text', 'watermark', 60)}
    </>}
    {section === 'business' && <>
      <fieldset className="invoice-layout-options"><legend>Header layout</legend>{(['stacked', 'split', 'compact'] as const).map((layout) => <label key={layout} className={draft.layout === layout ? 'active' : ''}><FormInput type="radio" name="layout" checked={draft.layout === layout} onChange={() => set('layout', layout)} /><span className={`invoice-layout-sketch ${layout}`}><i /><i /><i /></span>{layout}</label>)}</fieldset>
      {check('Show business logo', 'logo')}{draft.logo && <label>Logo width · {draft.logoSize} mm<FormInput type="range" min={12} max={40} value={draft.logoSize} onChange={(e) => set('logoSize', e.target.valueAsNumber)} /></label>}
      {text('Slogan', 'slogan', 120)}
      <p className="invoice-help">Company values, logo and signature come from <Link to="/app/settings/company">Business Settings</Link>. Labels below change captions only.</p>
    </>}
    {section === 'invoice' && <><label><span className="outlined-field-caption">Industry type</span><FormInput readOnly value={industry || 'Set in Business Settings'} /></label><div className="invoice-note">These are document field definitions. Actual invoice numbers and values are entered in the billing workflow. Numbering is unchanged.</div></>}
    {section === 'party' && <div className="invoice-note">Party values are sample data here. Custom fields define presentation without editing a party's master record.</div>}
    {section === 'items' && <>
      {check('Show item descriptions', 'description')}{check('Enable party-specific price history', 'priceHistory')}
      <p className="invoice-help">Last five sales prices in a sales workflow; purchase prices in a purchase workflow. Operator-only sample below, excluded from the invoice document.</p>
      {draft.priceHistory && <details className="invoice-history" open><summary>Sample history · Everyday notebook</summary><p>Sample Retail Store · PCS · exclusive of tax</p><WorkspaceTable embedded header={<tr><th>Date</th><th>Reference</th><th>Sales price</th></tr>}>
        {samplePriceHistory.map((row) => <tr key={row.reference}><td>{row.date}</td><td>{row.reference}</td><td>{row.price}</td></tr>)}
      </WorkspaceTable><p>No history is shown when the selected party/item has no transactions. Live lookup is not connected.</p></details>}
    </>}
    {section === 'miscellaneous' && <InvoiceMiscellaneousControls draft={draft} change={change} errors={errors} />}
    {showFields && !['style', 'print'].includes(section) && <FieldControls draft={draft} section={section} change={change} errors={errors} />}
  </>
}
