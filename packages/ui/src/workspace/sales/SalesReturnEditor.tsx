import { remainingReturnLine, definitiveWriteRejection } from '@pos/api-client'
import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { uuidv7 } from 'uuidv7'
import { PURCHASE_INVOICES_PATH, createTransactionReturnSchema, type CreateTransactionReturnInput, type PostedTransaction } from '@pos/contracts'
import { formatQty, formatScaledInteger, parseExactScaledDecimal, primaryStockQuantity, sumPaise } from '@pos/domain'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { workspaceField } from '../workspaceControls.ts'
import { CreateSalesInvoiceView } from './CreateSalesInvoice.tsx'
import { toast } from '../../store/toastStore.ts'
import { FormInput } from '../../components/FormControls.tsx'

export function SalesReturnEditor({ source, canWrite, prefix, register, save, onSaved, initialAttempt, previousReturns=[], automaticNumbering=false, issue, businessName = 'My Business', partyScope = source.businessId }: {
  previousReturns?:PostedTransaction[]; automaticNumbering?:boolean; issue?:(input:Omit<CreateTransactionReturnInput,'number'>)=>Promise<void>;
  businessName?: string; partyScope?: string
  source: PostedTransaction; canWrite: boolean; prefix: (date: string) => string | undefined; register: () => Promise<void>
  save: (input: CreateTransactionReturnInput) => Promise<void>; onSaved: () => void
  initialAttempt?: CreateTransactionReturnInput | undefined
}) {
  const purchase = source.kind === 'purchase'
  const noteLabel = purchase ? 'debit note' : 'credit note'
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const [date, setDate] = useState(today)
  const [serial, setSerial] = useState('')
  const [note, setNote] = useState('')
  const remaining=new Map(source.lines.map(line=>[line.id,remainingReturnLine(line,previousReturns.flatMap(row=>row.lines).filter(row=>row.sourceLineId===line.id))]));
  const [quantities, setQuantities] = useState(() => Object.fromEntries(source.lines.map(line => [line.id, formatScaledInteger(remaining.get(line.id)!.qtyMilli, 3)])))
  const [allocations, setAllocations] = useState<Record<string, string>>({})
  const [selectedSerials, setSelectedSerials] = useState(() => new Set(source.lines.flatMap(line => remaining.get(line.id)!.serialSelections?.map(serial => serial.serialId) ?? [])))
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(!!initialAttempt)
  const [accepted, setAccepted] = useState(false)
  const [discarded, setDiscarded] = useState(false)
  const [identity] = useState(() => ({ id: uuidv7(), mutationId: uuidv7() }))
  const submitted = useRef<CreateTransactionReturnInput | null>(initialAttempt ?? null)
  const lineIds = useRef(new Map(source.lines.map(line => [line.id, uuidv7()])))
  const action = useUIAction()
  const registrationIntent = useRef({}).current
  const revision = useMemo(() => ({}), [date, serial, note, quantities, allocations, selectedSerials])
  const form = useRef<HTMLDivElement>(null)
  const submit = (navigate = true) => action.run(async () => {
    setError('')
    try {
      if (!canWrite) throw new Error('Only the current owner can post a ' + noteLabel + '.')
      if (!submitted.current) {
        const series = prefix(date)
        if (!automaticNumbering && !series) throw new Error('Register this browser before saving a ' + noteLabel + '.')
        if (!automaticNumbering && (!/^\d{1,12}$/.test(serial) || Number(serial) < 1)) throw new Error('Enter an unused positive ' + noteLabel + ' sequence.')
        if (date < source.date || date > today) throw new Error('Return date must be between the invoice date and today.')
        const lines = source.lines.flatMap(line => {
          const quantity = parseExactScaledDecimal(quantities[line.id] ?? '', 3)
          if (quantity === null || quantity < 0 || quantity > remaining.get(line.id)!.qtyMilli) throw new Error(`${line.nameSnapshot}: use a quantity from 0 to ${formatQty(remaining.get(line.id)!.qtyMilli)}.`)
          if (!quantity) return []
          const primaryQuantity = primaryStockQuantity(quantity, line.primaryQtyPerUnitMilli ?? 1000)
          const serials = line.serialSelections?.filter(serial => selectedSerials.has(serial.serialId))
          if (line.serialSelections?.length && serials!.length * 1000 !== primaryQuantity) throw new Error(`${line.nameSnapshot}: select one original serial per whole primary unit returned.`)
          const selectedAllocations = line.stockAllocations?.length && line.stockAllocations.length > 1
            ? remaining.get(line.id)!.stockAllocations!.map((allocation, index) => {
              const value = parseExactScaledDecimal(allocations[line.id + ':' + index] ?? formatScaledInteger(allocation.qtyMilli, 3), 3)
              if (value === null || value < 0 || value > allocation.qtyMilli) throw new Error(`${line.nameSnapshot}: invalid return allocation quantity.`)
              return { godownId: allocation.godownId, batchId: allocation.batchId, qtyMilli: value }
            }).filter(allocation => allocation.qtyMilli > 0) : undefined
          if (selectedAllocations && sumPaise(selectedAllocations.map(allocation => allocation.qtyMilli)) !== primaryQuantity) throw new Error(`${line.nameSnapshot}: return allocations must equal ${formatQty(primaryQuantity)} primary units.`)
          return [{ id: lineIds.current.get(line.id)!, sourceLineId: line.id, qtyMilli: quantity,
            ...(selectedAllocations ? { stockAllocations: selectedAllocations } : {}), ...(serials?.length ? { serialSelections: serials } : {}) }]
        })
        const parsed = createTransactionReturnSchema.safeParse({ ...identity, sourceId: source.id, number: automaticNumbering?'LOCAL':series + serial.padStart(4, '0'), date, note, lines })
        if (!parsed.success) throw new Error(parsed.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message).join('\n'))
        submitted.current = parsed.data
      }
      if(automaticNumbering){const {number:_number,...input}=submitted.current;await issue!(input);}else await save(submitted.current)
      flushSync(() => { setAccepted(true); setUncertain(false) })
      toast.success((purchase ? 'Debit' : 'Credit') + ' note saved. Invoice settlement has been refreshed.')
      if (navigate) onSaved()
      return true
    } catch (failure) {
      const definite = definitiveWriteRejection(failure)
      if (definite && !uncertain) { submitted.current = null; setUncertain(false) } else if (submitted.current) setUncertain(true)
      setError(failure instanceof Error ? failure.message : 'Could not save ' + noteLabel + '.')
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[role="alert"]')?.focus())
      return false
    }
  }, revision)
  const busy = action.pending || accepted
  return <UnsavedDraftScope dirty={!accepted && !discarded} onSave={() => submit(false)} onDiscard={() => setDiscarded(true)} savingDisabled={busy}>
    <div ref={form}>
      <CreateSalesInvoiceView kind={purchase ? 'purchase' : 'sale'} {...(purchase ? { backHref: PURCHASE_INVOICES_PATH + '/view/' + source.id } : {})} businessName={businessName} partyScope={partyScope} creditNote invoiceId={source.id} posted={source}
        showPurchasePrice={false} loadParties={async () => []}
        loadParty={async () => { throw new Error('Credit notes use the original invoice party.') }}
        loadBankAccounts={async () => []} loadItems={async () => ({ items: [], categories: [] })} loadGodowns={async () => []}
        creditEditor={{ automatic:automaticNumbering, serial, prefix: prefix(date), date, note, error, busy, uncertain, canWrite,
          setSerial, setDate, setNote, save: () => { void submit() },
          register: () => { void action.run(async () => { try { await register(); return true } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not register browser.'); return false } }, registrationIntent) },
          quantities, setQuantity: (id, value) => setQuantities(previous => ({ ...previous, [id]: value })),
          lineDetails: id => {
            const line = source.lines.find(row => row.id === id)!
            return <div className="mt-2 grid gap-2 text-xs">
              {remaining.get(line.id)!.serialSelections?.map(serial => <label key={serial.serialId} className="flex items-center gap-2"><FormInput type="checkbox" checked={selectedSerials.has(serial.serialId)} onChange={event => setSelectedSerials(previous => { const next = new Set(previous); if (event.target.checked) next.add(serial.serialId); else next.delete(serial.serialId); return next })} />{line.serialNumbersSnapshot?.find(row => row.serialId === serial.serialId)?.number ?? serial.serialId}</label>)}
              {line.stockAllocations && line.stockAllocations.length > 1 && remaining.get(line.id)!.stockAllocations!.map((allocation, index) => <label key={index} className="grid gap-1">Return allocation {allocation.godownId} / {allocation.batchId ?? 'unbatched'} (primary unit)<FormInput className={workspaceField + ' w-full'} inputMode="decimal" value={allocations[line.id + ':' + index] ?? formatScaledInteger(allocation.qtyMilli, 3)} onChange={event => setAllocations(previous => ({ ...previous, [line.id + ':' + index]: event.target.value }))} /></label>)}
            </div>
          },
        }} />
    </div>
  </UnsavedDraftScope>
}
