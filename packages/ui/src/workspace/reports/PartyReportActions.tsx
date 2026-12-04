import { Button } from "../../components/Button.tsx";
import { ChevronDown, Download, Mail, Printer } from 'lucide-react'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { toast } from '../../store/toastStore.ts'

/** Presentation only until report email/download/print workflows are connected. */
export function PartyReportActions() {
  const unavailable = () => toast.warning('This action will be available in a later update.')
  return <div className="outstanding-actions"><Button type="button" onClick={unavailable}><Mail size={16} />Email Excel</Button><ActionMenu label="Download Excel" menuWidth={170} triggerClassName="outstanding-download" trigger={<><Download size={16} />Download Excel<ChevronDown size={15} /></>} actions={[{ label: 'Download Excel', onClick: unavailable }, { label: 'Download PDF', onClick: unavailable }]} /><Button type="button" onClick={unavailable}><Printer size={16} />Print PDF</Button></div>
}
