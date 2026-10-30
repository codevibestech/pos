import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Phone } from 'lucide-react'
import { formatINR, formatQty } from '@pos/domain'
import { useAppStore } from '@pos/ui'
import { SAMPLE_ACTIVITIES } from '../settings/activityPreview'
import { useBusinessSettingsPreview } from '../settings/BusinessSettingsPreview'
import './audit-voucher.css'

const voucherLines = {
  'activity-8': { item: 'Sample Product', qtyMilli: 5000, ratePaise: 50000, words: 'Two Thousand Five Hundred Rupees' },
  'activity-7': { item: 'Sample Product', qtyMilli: 1000, ratePaise: 100000, words: 'One Thousand Rupees' },
  'activity-24': { item: 'Sample Product', qtyMilli: 1000, ratePaise: 8500, words: 'Eighty Five Rupees' },
  'activity-23': { item: 'Sample Product', qtyMilli: 1000, ratePaise: 574500, words: 'Five Thousand Seven Hundred Forty Five Rupees' },
}
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true })

export default function AuditVoucher() {
  const { activityId } = useParams()
  const activity = SAMPLE_ACTIVITIES.find((item) => item.id === activityId)
  const currentUser = useAppStore((state) => state.currentUser)
  const { saved } = useBusinessSettingsPreview()
  const businessName = saved?.draft.name ?? currentUser?.name ?? 'My Business'
  const phone = saved?.draft.phone ?? currentUser?.phone
  const line = activity ? voucherLines[activity.id as keyof typeof voucherLines] : undefined

  return <section className="audit-voucher" aria-labelledby="voucher-title">
    <header className="audit-voucher-header"><Link to="/app/settings/users?selected=user_activity" aria-label="Back to user activities"><ArrowLeft size={21} /></Link><h1 id="voucher-title">Voucher</h1><span>Preview</span></header>
    {!activity || !line ? <div className="audit-voucher-missing"><p>Voucher not found.</p><Link to="/app/settings/users?selected=user_activity">Back to user activities</Link></div> : <div className="audit-voucher-layout">
      <div className="audit-voucher-scroll" tabIndex={0} aria-label="Voucher document preview">
        <article className="voucher-paper">
          <div className="voucher-company"><span className="voucher-kind">{activity.kind === 'purchase' ? 'PURCHASE' : 'SALE'}</span><div className="voucher-brand">{saved?.images.logo ? <img src={saved.images.logo} alt="Business logo" /> : <span className="voucher-brand-placeholder">{businessName.charAt(0).toUpperCase()}</span>}<div><h2>{businessName}</h2>{phone && <p><Phone size={14} />{phone}</p>}</div></div></div>
          <dl className="voucher-meta"><div><dt>{activity.kind === 'purchase' ? 'Purchase No.' : 'Invoice No.'}</dt><dd>{activity.reference.replace('#', '')}</dd></div><div><dt>{activity.kind === 'purchase' ? 'Purchase Date' : 'Invoice Date'}</dt><dd>{dateFormat.format(new Date(activity.at))}</dd></div></dl>
          <div className="voucher-party"><h3>{activity.kind === 'purchase' ? 'BILL FROM' : 'BILL TO'}</h3><p>{activity.party}</p></div>
          <div className="voucher-lines"><table><caption className="sr-only">Voucher items</caption><thead><tr><th scope="col">No</th><th scope="col">Items</th><th scope="col">Qty.</th><th scope="col">Rate</th><th scope="col">Total</th></tr></thead><tbody><tr><td>1</td><td>{line.item}</td><td>{formatQty(line.qtyMilli)} PCS</td><td>{formatINR(line.ratePaise)}</td><td>{formatINR(activity.amountPaise)}</td></tr></tbody></table></div>
          <div className="voucher-subtotal"><span>SUBTOTAL</span><span>{formatQty(line.qtyMilli)}</span><strong>{formatINR(activity.amountPaise)}</strong></div>
          <footer className="voucher-footer"><div className="voucher-terms"><h3>Terms &amp; Conditions</h3><p>1. Goods once sold will not be taken back or exchanged.</p><p>2. All disputes are subject to local jurisdiction only.</p></div><div className="voucher-totals"><div><strong>Total Amount</strong><strong>{formatINR(activity.amountPaise)}</strong></div><div><span>Paid Amount</span><span>{formatINR(0)}</span></div><h3>Total Amount (in words)</h3><p>{line.words}</p></div></footer>
        </article>
      </div>
      <aside className="voucher-history" aria-labelledby="voucher-history-title"><div className="voucher-history-panel"><h2 id="voucher-history-title">Version History</h2><label className="voucher-history-entry"><span className="voucher-version">1.0</span><span>{dateFormat.format(new Date(activity.at))} {timeFormat.format(new Date(activity.at))}<small>Created by <span>{activity.actorName}</span></small></span><input type="radio" name="voucher-version" checked readOnly aria-label="Version 1.0" /></label></div></aside>
    </div>}
  </section>
}
