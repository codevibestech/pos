import { useId, useRef, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Settings, X } from 'lucide-react';
import { LoadingSpinner } from '../../components/AsyncState.tsx';
import { Button, IconButton } from '../../components/Button.tsx';
import { FormInput } from '../../components/FormControls.tsx';
import { workspaceButton } from '../workspaceControls.ts';
import { VoucherEditorSection } from './VoucherEditorLayout.tsx';
import './voucher-bill-to.css';

export type VoucherBillingParty = { id: string; name: string; phone: string | null };
const dashed = 'rounded border border-dashed border-current text-sm text-primary-deep';

export function VoucherBillTo({ party, address, details, picker, error, changeDisabled, onSettings, onEditParty, heading = 'Bill To', compact = false, onClear }: {
  party: VoucherBillingParty | null;
  address?: ReactNode;
  details?: ReactNode;
  picker: {
    open: boolean; search: string; rows: readonly VoucherBillingParty[]; pending?: boolean; failed?: boolean;
    onOpen: () => void; onClose: () => void; onSearch: (value: string) => void;
    onSelect: (party: VoucherBillingParty) => void; onRetry?: (() => void) | undefined; onCreate?: (() => void) | undefined;
  };
  error?: string | undefined;
  changeDisabled?: boolean;
  onSettings?: () => void;
  onEditParty?: (() => void) | undefined;
  heading?: string;
  compact?: boolean;
  onClear?: () => void;
}) {
  const resultsId = useId();
  const errorId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const restoreFocus = () => requestAnimationFrame(() => trigger.current?.focus());
  const closePicker = () => { picker.onClose(); restoreFocus(); };
  const aria = { 'aria-invalid': Boolean(error), 'aria-describedby': error ? errorId : undefined };

  return <VoucherEditorSection heading={heading} actions={<div className="flex flex-wrap items-center gap-2">
    {party && !compact && <Button ref={trigger} type="button" disabled={changeDisabled} aria-expanded={picker.open} aria-controls={picker.open ? resultsId : undefined}
      className={workspaceButton + ' enabled:cursor-pointer'} onClick={picker.open ? picker.onClose : picker.onOpen}>Change Party</Button>}
    {party && onEditParty && <Button type="button" className={workspaceButton + ' cursor-pointer'} onClick={onEditParty}>Edit Party</Button>}
    {onClear && party && !compact && <Button type="button" variant="neutral" onClick={onClear}>Clear Party</Button>}
    {onSettings && <IconButton type="button" className={workspaceButton + ' cursor-pointer px-2'} aria-label="Billing settings" title="Billing settings"
      onClick={onSettings}><Settings size={16} /></IconButton>}
  </div>}>
    <div className="relative p-3" onBlur={event => {
      if (picker.open && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) picker.onClose();
    }} onKeyDown={event => {
      if (!picker.open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closePicker();
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const buttons = Array.from(results.current?.querySelectorAll<HTMLButtonElement>('[data-party-result]') ?? []);
        if (!buttons.length) return;
        const current = buttons.findIndex(button => button === event.target);
        if (current < 0 && !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        const next = event.key === 'ArrowDown' ? current + 1 : current < 0 ? buttons.length - 1 : current - 1;
        buttons[(next + buttons.length) % buttons.length]?.focus();
      }
    }}>
      {picker.open ? <div className="relative">
        <div className="voucher-bill-to-search flex items-center rounded border border-border bg-white">
          <FormInput {...aria} autoFocus className="min-h-9 min-w-0 flex-1 px-3 text-sm outline-none" aria-label="Search party by name or number"
            placeholder="Search party by name or number" aria-controls={resultsId} value={picker.search} onChange={event => picker.onSearch(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
          <IconButton type="button" aria-label="Close party search" title="Close party search" aria-controls={resultsId}
            aria-expanded={true} className="grid min-h-9 shrink-0 cursor-pointer place-items-center rounded px-3" onClick={closePicker}>
            <ChevronUp size={16} aria-hidden="true" />
          </IconButton>
        </div>
        <div ref={results} id={resultsId} role="group" aria-label="Party search results" className="absolute inset-x-0 top-full z-10 rounded border border-border bg-white text-sm shadow-lg">
          <div className="flex justify-between bg-surface-sunken px-3 py-2 text-xs"><span>Party Name</span><span>Balance</span></div>
          <div className="max-h-64 overflow-y-auto">
            {picker.failed ? <p className="p-3">Could not load parties. <Button type="button" className="underline" onClick={picker.onRetry}>Retry</Button></p>
              : picker.pending ? <LoadingSpinner compact label="Searching parties" />
              : !picker.rows.length ? <p role="status" className="p-3">No parties found.</p>
              : picker.rows.map(row => <Button type="button" key={row.id} data-party-result className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-border px-3 py-3 text-left hover:bg-primary/5 focus-visible:bg-primary/5"
                onClick={() => { picker.onSelect(row); picker.onClose(); restoreFocus(); }}>
                <span className="min-w-0 wrap-anywhere">{row.name}{row.phone && <small className="ml-2 text-ink-muted">{row.phone}</small>}</span>
                <span aria-label="Balance unavailable">—</span>
              </Button>)}
          </div>
          {picker.onCreate && <div className="p-2"><Button type="button" className={dashed + ' grid min-h-9 w-full cursor-pointer place-items-center'}
            onClick={() => { picker.onClose(); picker.onCreate?.(); }}>+ Create Party</Button></div>}
        </div>
      </div> : compact ? <>
        <div className="voucher-bill-to-search flex items-center rounded border border-border bg-white">
          <Button ref={trigger} {...aria} type="button" aria-expanded={false} disabled={changeDisabled}
            className="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded px-3 text-left text-sm text-ink-muted enabled:cursor-pointer disabled:bg-surface-sunken"
            onClick={picker.onOpen}>
            <span className="wrap-anywhere">{party?.name ?? 'Search party by name or number'}</span>
            {(!party || !onClear || changeDisabled) && <ChevronDown size={16} className="shrink-0" aria-hidden="true" />}
          </Button>
          {party && onClear && !changeDisabled && <IconButton type="button" aria-label="Clear party" title="Clear party"
            className="grid min-h-9 shrink-0 cursor-pointer place-items-center rounded px-3" onClick={() => { onClear(); restoreFocus(); }}>
            <X size={16} aria-hidden="true" />
          </IconButton>}
        </div>
        {party && details && <div className="mt-2">{details}</div>}
      </> : party ? <div className="min-h-32 space-y-2 wrap-anywhere">
        <h3 className="text-base font-semibold text-ink">{party.name}</h3>
        {address && <p className="whitespace-pre-wrap text-sm">{address}</p>}
        {details}
        {party.phone && <p className="text-sm"><span className="text-ink-muted">Phone Number </span>{party.phone}</p>}
      </div> : <Button ref={trigger} {...aria} type="button" aria-expanded={false} className={dashed + ' h-36 w-52 max-w-full cursor-pointer'}
        onClick={picker.onOpen}>+ Add Party</Button>}
      {error && <p id={errorId} aria-live="polite" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  </VoucherEditorSection>;
}
