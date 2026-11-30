import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { uuidv7 } from 'uuidv7'
import { createTransactionReturnSchema, type CreateTransactionReturnInput, type PostedTransaction } from '@pos/contracts'
import { formatQty, formatScaledInteger, parseExactScaledDecimal, primaryStockQuantity, sumPaise } from '@pos/domain'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { workspaceField } from '../workspaceControls.ts'
import { CreateSalesInvoiceView } from './CreateSalesInvoice.tsx'
import { toast } from '../../store/toastStore.ts'

export function SalesReturnEditor({ source, canWrite, prefix, register, save, onSaved, initialAttempt, businessName = 'My Business', partyScope = source.businessId }: {
  businessName?: string; partyScope?: string
  source: PostedTransaction; canWrite: boolean; prefix: (date: string) => string | undefined; register: () => Promise<void>
  save: (input: CreateTransactionReturnInput) => Promise<void>; onSaved: () => void
  initialAttempt?: CreateTransactionReturnInput | undefined
}) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const [date, setDate] = useState(today)
  const [serial, setSerial] = useState('')
  const [note, setNote] = useState('')
  const [quantities, setQuantities] = useState(() => Object.fromEntries(source.lines.map(line => [line.id, formatScaledInteger(line.qtyMilli, 3)])))
  const [allocations, setAllocations] = useState<Record<string, string>>({})
  const [selectedSerials, setSelectedSerials] = useState(() => new Set(source.lines.flatMap(line => line.serialSelections?.map(serial => serial.serialId) ?? [])))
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
      if (!canWrite) throw new Error('Only the current owner can post a credit note.')
      if (!submitted.current) {
        const series = prefix(date)
        if (!series) throw new Error('Register this browser before saving a credit note.')
        if (!/^\d{1,12}$/.test(serial) || Number(serial) < 1) throw new Error('Enter an unused positive credit-note sequence.')
        if (date < source.date || date > today) throw new Error('Return date must be between the invoice date and today.')
        const lines = source.lines.flatMap(line => {
          const quantity = parseExactScaledDecimal(quantities[line.id] ?? '', 3)
          if (quantity === null || quantity < 0 || quantity > line.qtyMilli) throw new Error(`${line.nameSnapshot}: use a quantity from 0 to ${formatQty(line.qtyMilli)}.`)
          if (!quantity) return []
          const primaryQuantity = primaryStockQuantity(quantity, line.primaryQtyPerUnitMilli ?? 1000)
          const serials = line.serialSelections?.filter(serial => selectedSerials.has(serial.serialId))
          if (line.serialSelections?.length && serials!.length * 1000 !== primaryQuantity) throw new Error(`${line.nameSnapshot}: select one original serial per whole primary unit returned.`)
          const selectedAllocations = line.stockAllocations?.length && line.stockAllocations.length > 1
            ? line.stockAllocations.map((allocation, index) => {
              const value = parseExactScaledDecimal(allocations[line.id + ':' + index] ?? formatScaledInteger(allocation.qtyMilli, 3), 3)
              if (value === null || value < 0 || value > allocation.qtyMilli) throw new Error(`${line.nameSnapshot}: invalid return allocation quantity.`)
              return { godownId: allocation.godownId, batchId: allocation.batchId, qtyMilli: value }
            }).filter(allocation => allocation.qtyMilli > 0) : undefined
          if (selectedAllocations && sumPaise(selectedAllocations.map(allocation => allocation.qtyMilli)) !== primaryQuantity) throw new Error(`${line.nameSnapshot}: return allocations must equal ${formatQty(primaryQuantity)} primary units.`)
          return [{ id: lineIds.current.get(line.id)!, sourceLineId: line.id, qtyMilli: quantity,
            ...(selectedAllocations ? { stockAllocations: selectedAllocations } : {}), ...(serials?.length ? { serialSelections: serials } : {}) }]
        })
        const parsed = createTransactionReturnSchema.safeParse({ ...identity, sourceId: source.id, number: series + serial.padStart(4, '0'), date, note, lines })
        if (!parsed.success) throw new Error(parsed.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message).join('\n'))
        submitted.current = parsed.data
      }
      await save(submitted.current)
      flushSync(() => { setAccepted(true); setUncertain(false) })
      toast.success('Credit note saved. Invoice settlement has been refreshed.')
      if (navigate) onSaved()
      return true
    } catch (failure) {
      const definite = failure && typeof failure === 'object' && 'status' in failure && typeof failure.status === 'number' && failure.status >= 400 && failure.status < 500 && ![408, 429].includes(failure.status)
      if (definite && !uncertain) { submitted.current = null; setUncertain(false) } else if (submitted.current) setUncertain(true)
      setError(failure instanceof Error ? failure.message : 'Could not save credit note.')
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[role="alert"]')?.focus())
      return false
    }
  }, revision)
  const busy = action.pending || accepted
  return <UnsavedDraftScope dirty={!accepted && !discarded} onSave={() => submit(false)} onDiscard={() => setDiscarded(true)} savingDisabled={busy}>
    <div ref={form}>
      <CreateSalesInvoiceView businessName={businessName} partyScope={partyScope} creditNote invoiceId={source.id} posted={source}
        showPurchasePrice={false} loadParties={async () => []}
        loadParty={async () => { throw new Error('Credit notes use the original invoice party.') }}
        loadBankAccounts={async () => []} loadItems={async () => ({ items: [], categories: [] })} loadGodowns={async () => []}
        creditEditor={{ serial, prefix: prefix(date), date, note, error, busy, uncertain, canWrite,
          setSerial, setDate, setNote, save: () => { void submit() },
          register: () => { void action.run(async () => { try { await register(); return true } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not register browser.'); return false } }, registrationIntent) },
          quantities, setQuantity: (id, value) => setQuantities(previous => ({ ...previous, [id]: value })),
          lineDetails: id => {
            const line = source.lines.find(row => row.id === id)!
            return <div className="mt-2 grid gap-2 text-xs">
              {line.serialSelections?.map(serial => <label key={serial.serialId} className="flex items-center gap-2"><input type="checkbox" checked={selectedSerials.has(serial.serialId)} onChange={event => setSelectedSerials(previous => { const next = new Set(previous); if (event.target.checked) next.add(serial.serialId); else next.delete(serial.serialId); return next })} />{line.serialNumbersSnapshot?.find(row => row.serialId === serial.serialId)?.number ?? serial.serialId}</label>)}
              {line.stockAllocations && line.stockAllocations.length > 1 && line.stockAllocations.map((allocation, index) => <label key={index} className="grid gap-1">Return allocation {allocation.godownId} / {allocation.batchId ?? 'unbatched'} (primary unit)<input className={workspaceField + ' w-full'} inputMode="decimal" value={allocations[line.id + ':' + index] ?? formatScaledInteger(allocation.qtyMilli, 3)} onChange={event => setAllocations(previous => ({ ...previous, [line.id + ':' + index]: event.target.value }))} /></label>)}
            </div>
          },
        }} />
    </div>
  </UnsavedDraftScope>
}
