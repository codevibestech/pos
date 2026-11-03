import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Star } from 'lucide-react'

export function PartyReportHeader({ title, titleId, backTo, previewLabel, actions }: { title: string; titleId: string; backTo: string; previewLabel?: string | undefined; actions?: ReactNode }) {
  const [favourite, setFavourite] = useState(false)
  return <header className="outstanding-header"><Link to={backTo} aria-label="Back to parties"><ArrowLeft size={22} /></Link><h1 id={titleId}>{title}</h1><button type="button" className="outstanding-favourite" aria-pressed={favourite} onClick={() => setFavourite((current) => !current)}><Star size={19} fill={favourite ? 'currentColor' : 'none'} />{favourite ? 'Favourited' : 'Favourite'}</button>{previewLabel && <span className="outstanding-preview">{previewLabel}</span>}{actions}</header>
}
