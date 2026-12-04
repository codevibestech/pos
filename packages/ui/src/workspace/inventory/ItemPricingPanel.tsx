import { WorkspaceDetailCard } from '../../components/WorkspaceDetailCard.tsx'
import { useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { patchItemPricingSchema, putItemPartyPriceSchema } from '@pos/contracts'
import { formatINR, formatQty, formatScaledInteger, parseExactScaledDecimal } from '@pos/domain'
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx'
import { Button } from '../../components/Button.tsx'
import { FormInput } from '../../components/FormControls.tsx'
import { PagePagination } from '../../components/Pagination.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'
import { PartySelector } from '../parties/PartySelector.tsx'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { InventoryForm, InventoryInputError, inventoryFormText } from './InventoryEditors.tsx'
import type { InventoryItem, ItemManagement } from './InventoryIntegration.ts'

type Pricing = Awaited<ReturnType<ItemManagement['pricing']>>['pricing']
type PartyPrice = Pricing['partyPrices'][number]
type Action = { kind: 'wholesale'; price: Pricing['wholesale'] } | { kind: 'party'; price?: PartyPrice; name?: string | undefined } | { kind: 'remove'; partyId?: string; name: string }
const pageSize = 20

export function ItemPricingPanel({ item, management, canWrite }: { item: InventoryItem; management: ItemManagement; canWrite: boolean }) {
  const [page, setPage] = useState(1)
  const [edit, setEdit] = useState<{ action: Action; version: number }>()
  const read = useQuery({ ...workspaceReadPolicy, queryKey: [...management.catalogKey, 'pricing', item.id], queryFn: () => management.pricing(item.id) })
  const pricing = read.data?.pricing
  const total = pricing?.partyPrices.length ?? 0
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)))
  const rows = pricing?.partyPrices.slice((currentPage - 1) * pageSize, currentPage * pageSize) ?? []
  const parties = useQueries({ queries: rows.map(({ partyId }) => ({
    ...workspaceReadPolicy, queryKey: [...management.catalogKey, 'pricing-party', partyId], queryFn: () => management.party(partyId),
  })) })
  const batched = item.tracking.mode === 'batch'
  const canEdit = canWrite && !read.isError && !read.isPaused
  const open = (action: Action) => { if (canEdit && pricing) setEdit({ action, version: pricing.version }) }
  const columns = ['Party', 'Rate', ...(canWrite ? ['Actions'] : [])]

  return <WorkspaceDetailCard className="inventory-tracking" label="Wholesale and party pricing">
    <header><h3>Wholesale &amp; Party Pricing</h3></header>
    {(read.isError || read.isPaused) && <AsyncError title="Could not load item pricing." onRetry={() => { void read.refetch() }} />}
    {read.isPending && !read.isPaused && <ContentSkeleton label="Loading item pricing" cards={1} />}
    {pricing && <>
      {batched && <p className="px-3 text-ink-muted">Batched items use batch prices.</p>}
      <header><h3>Wholesale Price</h3>
        <p>{pricing.wholesale ? `${formatINR(pricing.wholesale.pricePaise)} / ${item.unit} · ${pricing.wholesale.priceIncludesTax ? 'With Tax' : 'Without Tax'} · Minimum ${formatQty(pricing.wholesale.minQtyMilli)} ${item.unit}` : 'No wholesale price set.'}</p>
        {canEdit && !batched && <Button className="workspace-record-button" onClick={() => open({ kind: 'wholesale', price: pricing.wholesale })}>{pricing.wholesale ? 'Edit Wholesale Price' : 'Set Wholesale Price'}</Button>}
        {canEdit && pricing.wholesale && <Button className="workspace-record-button" onClick={() => open({ kind: 'remove', name: 'wholesale price' })}>Remove Wholesale Price</Button>}
      </header>
      <header><h3>Party-specific Prices</h3>{canEdit && !batched && <Button className="workspace-record-button" onClick={() => open({ kind: 'party' })}>Add Party Price</Button>}</header>
      <WorkspaceTable label="Party-specific item prices" className="inventory-table-wrap" header={<TableHeaderRow columns={columns} />}>
        {rows.map((row, index) => {
          const party = parties[index]
          const name = party?.data?.party.name
          return <tr key={row.partyId}>
            <td>{party?.isPending && !party.isPaused ? <ContentSkeleton label="Loading party name" cards={1} /> : name ?? 'Party unavailable'}{party?.isError && <Button type="button" onClick={() => { void party.refetch() }}>Retry</Button>}</td>
            <td>{formatINR(row.pricePaise)} / {item.unit} · {row.priceIncludesTax ? 'With Tax' : 'Without Tax'}</td>
            {canWrite && <td>{canEdit && <div className="flex flex-wrap gap-1">
              {!batched && <Button className="workspace-record-button" onClick={() => open({ kind: 'party', price: row, name })}>Edit Party Price</Button>}
              <Button className="workspace-record-button" onClick={() => open({ kind: 'remove', partyId: row.partyId, name: name ?? 'this party' })}>Remove Party Price</Button>
            </div>}</td>}
          </tr>
        })}
        {!rows.length && <tr><td colSpan={columns.length}>No party-specific prices set.</td></tr>}
      </WorkspaceTable>
      {total > pageSize && <nav className="flex items-center justify-end gap-2 p-2" aria-label="Party price pages"><PagePagination
        page={currentPage} onPageChange={setPage} pageInfo={{ perPage: pageSize, totalCount: total }} status={`Page ${currentPage}`} /></nav>}
    </>}
    {edit && <PricingForm item={item} action={edit.action} version={edit.version} management={management} onClose={() => setEdit(undefined)} />}
  </WorkspaceDetailCard>
}

function PricingForm({ item, action, version, management, onClose }: {
  item: InventoryItem; action: Action; version: number; management: ItemManagement; onClose: () => void
}) {
  const [party, setParty] = useState<{ id: string; name: string } | null>(null)
  const remove = action.kind === 'remove'
  const title = action.kind === 'wholesale' ? 'Wholesale Price' : action.kind === 'party' ? 'Party Price' : action.partyId ? 'Remove Party Price' : 'Remove Wholesale Price'
  return <InventoryForm title={title} submitLabel={remove ? 'Remove' : 'Save'} onClose={onClose} onSave={async (form, mutationId) => {
    const common = { baseVersion: version, mutationId }
    if (action.kind === 'remove') {
      if (action.partyId) await management.deletePartyPrice(item.id, action.partyId, common)
      else await management.patchPricing(item.id, { ...common, wholesale: null })
      return
    }
    const pricePaise = parseExactScaledDecimal(inventoryFormText(form, 'price'), 2)
    if (pricePaise === null || pricePaise < 0) throw new InventoryInputError('Enter a price of zero or more with up to two decimal places.')
    const price = { pricePaise, priceIncludesTax: form.has('tax') }
    if (action.kind === 'wholesale') {
      const minQtyMilli = parseExactScaledDecimal(inventoryFormText(form, 'minQty'), 3)
      if (minQtyMilli === null || minQtyMilli <= 0) throw new InventoryInputError('Enter a positive minimum quantity with up to three decimal places.')
      await management.patchPricing(item.id, patchItemPricingSchema.parse({ ...common, wholesale: { ...price, minQtyMilli } }))
    } else {
      const partyId = action.price?.partyId ?? inventoryFormText(form, 'partyId')
      if (!partyId) throw new InventoryInputError('Select a party.')
      await management.putPartyPrice(item.id, partyId, putItemPartyPriceSchema.parse({ ...common, ...price }))
    }
  }}>
    {action.kind === 'remove' ? <p className="col-span-full">Remove the saved rate for {action.name}?</p> : <>
      {action.kind === 'party' && (action.price ? <p className="col-span-full">{action.name ?? 'Party unavailable'}</p> : <div className="col-span-full">
        <PartySelector scope={management.scope} loadParties={management.listParties} selected={party} onChange={setParty} />
        <FormInput type="hidden" name="partyId" value={party?.id ?? ''} />
      </div>)}
      <label className="party-form-field">Price per {item.unit}<FormInput name="price" inputMode="decimal" defaultValue={action.price ? formatScaledInteger(action.price.pricePaise, 2) : ''} /></label>
      {action.kind === 'wholesale' && <label className="party-form-field">Minimum Quantity ({item.unit})<FormInput name="minQty" inputMode="decimal" defaultValue={action.price ? formatScaledInteger(action.price.minQtyMilli, 3) : ''} /></label>}
      <label className="flex items-center gap-2"><FormInput type="checkbox" name="tax" defaultChecked={action.price?.priceIncludesTax ?? Boolean(item.priceIsInclusive)} /> Price includes tax</label>
    </>}
  </InventoryForm>
}
