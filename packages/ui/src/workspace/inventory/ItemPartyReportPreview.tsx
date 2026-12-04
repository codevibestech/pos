import { WorkspaceDetailCard } from '../../components/WorkspaceDetailCard.tsx'
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { useState } from 'react'
import { formatINR, formatQty } from '@pos/domain'
import { InventoryReportToolbar, stockReportCutoff } from './StockDetailsPreview.tsx'

const sample = { itemCode: '120001', date: '2026-11-08', party: 'Demo Retail Store', salesQty: 750, salesAmount: 1500, purchaseQty: 0, purchaseAmount: 0 }

export function ItemPartyReportPreview({ itemCode, live = false }: { itemCode: string; live?: boolean }) {
  const [days, setDays] = useState('365')
  const showSample = !live && itemCode === sample.itemCode && (days === 'all' || sample.date >= stockReportCutoff(days))

  return <WorkspaceDetailCard className="inventory-tracking" label="Party wise report">
    <InventoryReportToolbar days={days} onChange={setDays} hint={live ? 'Party-wise item reporting requires API support.' : 'Sample report data. Downloads and printing are unavailable.'} />
    <div className="inventory-table-wrap">
      <WorkspaceTable
        embedded
        header={<tr><th scope="col">Party Name</th><th scope="col">Sales Quantity</th><th scope="col">Sales Amount</th><th scope="col">Purchase Quantity</th><th scope="col">Purchase Amount</th></tr>}
      >
        {showSample ? <tr><td>{sample.party}</td><td>{formatQty(sample.salesQty)}</td><td>{formatINR(sample.salesAmount)}</td><td>{formatQty(sample.purchaseQty)}</td><td>{formatINR(sample.purchaseAmount)}</td></tr>
        : <tr><td colSpan={5}>{live ? 'Report data is unavailable.' : 'No party activity in this date range.'}</td></tr>}
      </WorkspaceTable>
    </div>
  </WorkspaceDetailCard>
}
