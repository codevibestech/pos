import { Button } from "../../components/Button.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useState, type ReactNode } from 'react'
import { Star } from 'lucide-react'

export function PartyReportHeader({ title, titleId, backTo, previewLabel, actions }: { title: string; titleId: string; backTo: string; previewLabel?: string | undefined; actions?: ReactNode }) {
  const [favourite, setFavourite] = useState(false)
  return <WorkspaceHeader
    className="outstanding-header"
    titleId={titleId}
    title={title}
    leading={<WorkspaceBackButton label="Back to parties" iconSize={22} to={backTo} />}
    actions={<>
      <Button type="button" className="outstanding-favourite" aria-pressed={favourite} onClick={() => setFavourite((current) => !current)}><Star size={19} fill={favourite ? 'currentColor' : 'none'} />{favourite ? 'Favourited' : 'Favourite'}</Button>
      {previewLabel && <span className="outstanding-preview">{previewLabel}</span>}
      {actions}
    </>}
  />
}
