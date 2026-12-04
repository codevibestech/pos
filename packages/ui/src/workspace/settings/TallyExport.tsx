import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { PendingButton } from '../../components/AsyncState.tsx';
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { CalendarDays, FileOutput, Play } from 'lucide-react'
import './tally-export.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

export default function TallyExportView() {
  const location = useLocation()
  const { saved: savedBusiness, exportTally, preview } = useWorkspaceUI()
  const action = useUIAction()
  const initialEmail = savedBusiness?.draft.email ?? (typeof location.state?.email === 'string' ? location.state.email : '')
  const [range, setRange] = useState('previous-fiscal-year')
  const [email, setEmail] = useState(initialEmail)
  const [caEmail, setCaEmail] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const value = useMemo(() => ({ range, email, caEmail, from, to }), [range, email, caEmail, from, to])
  const resetPreview = () => setSubmitted(false)

  return <section className="tally-export" aria-labelledby="tally-export-title">
    <WorkspaceHeader
      className="tally-export-header"
      titleId="tally-export-title"
      title="Tally Export"
      leading={<WorkspaceBackButton label="Back to Manage Business" iconSize={21} to="/app/settings/company" />}
    />
    <div className="tally-export-body">
      <WorkspaceForm noValidate={false} inert={action.pending} className="tally-export-form" onSubmit={(event) => { if (!event.currentTarget.reportValidity()) return; void action.run(async () => { if (await exportTally(value) === false) return false; setSubmitted(true); return true }, value) }}>
        <p className="tally-export-intro">Choose date range and enter email for data export</p>
        <label className="tally-export-field"><span className="outlined-field-caption">Select Date Range <span>*</span></span><div className="tally-export-select"><CalendarDays size={16} aria-hidden="true" /><FormSelect required value={range} onChange={(event) => { setRange(event.target.value); resetPreview() }}><option value="previous-fiscal-year">Previous Fiscal Year</option><option value="current-fiscal-year">Current Fiscal Year</option><option value="custom">Custom Date Range</option></FormSelect></div></label>
        {range === 'custom' && <div className="tally-export-dates"><label className="tally-export-field"><span className="outlined-field-caption">From <span>*</span></span><FormInput type="date" required value={from} max={to || undefined} onInput={(event) => { setFrom(event.currentTarget.value); resetPreview() }} /></label><label className="tally-export-field"><span className="outlined-field-caption">To <span>*</span></span><FormInput type="date" required value={to} min={from || undefined} onInput={(event) => { setTo(event.currentTarget.value); resetPreview() }} /></label></div>}
        <label className="tally-export-field"><span className="outlined-field-caption">Your Email <span>*</span></span><FormInput type="email" autoComplete="email" required maxLength={254} placeholder="Enter your email" value={email} onChange={(event) => { setEmail(event.target.value); resetPreview() }} /></label>
        <label className="tally-export-field"><span className="outlined-field-caption">CA Email (Optional)</span><FormInput type="email" maxLength={254} placeholder="CA email" value={caEmail} onChange={(event) => { setCaEmail(event.target.value); resetPreview() }} /></label>
        <p className="tally-export-note"><strong>Note:</strong> Exported file should arrive in 24–48 hours to your email inbox</p>
        <PendingButton pending={action.pending} className="tally-export-submit" type="submit" disabled={action.pending || submitted}>Export</PendingButton>
        {submitted && <p className="tally-export-status" role="status">{preview ? 'Preview only. No export has been requested or email sent.' : 'Export requested.'}</p>}
      </WorkspaceForm>
      <section className="tally-export-guide" aria-labelledby="tally-guide-heading"><h2 id="tally-guide-heading">How to export your data to Tally</h2><p>Watch a video to learn how to export your data to Tally</p><div className="tally-export-video"><div className="tally-export-video-heading"><FileOutput size={20} /><span>Export your data to Tally</span></div><div className="tally-export-video-center"><span className="tally-export-play"><Play size={30} fill="currentColor" /></span><p>Video guide coming soon</p></div><span className="tally-export-video-footer">Vouchers, items and parties</span></div></section>
    </div>
  </section>
}
