import type { Ref } from 'react'
import './invoice-document.css'
import { formatINR, formatQty, sumPaise } from '@pos/domain'
import { WorkspaceTable } from '../../components/WorkspaceTable.tsx'
import type { SalesInvoiceDetailData } from './SalesInvoiceDetail.tsx'

const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' })

export function InvoiceDocument({
  businessName,
  documentLabel,
  invoice,
  purchase = false,
  documentRef,
}: {
  businessName: string
  documentLabel: string
  invoice: SalesInvoiceDetailData['transaction']
  purchase?: boolean
  documentRef?: Ref<HTMLElement>
}) {
  const { number } = invoice
  const amount = invoice.totals.totalPaise
  const tax = sumPaise([
    invoice.totals.cgstPaise,
    invoice.totals.sgstPaise,
    invoice.totals.igstPaise,
    invoice.totals.cessPaise,
  ])
  return (
    <article
      ref={documentRef}
      className={
        (purchase ? 'quote-document ' : '') +
        'mx-auto max-w-4xl rounded border border-border bg-white p-4 text-sm text-ink md:p-7'
      }
    >
      <p className="mb-3 text-xs font-semibold">
        {documentLabel.toUpperCase()}{' '}
        {!purchase && <span className="ml-2 font-normal text-ink-muted">ORIGINAL FOR RECIPIENT</span>}
      </p>
      <div className="grid grid-cols-2 border border-border">
        <strong className="border-r border-border p-3">{businessName}</strong>
        <div className="grid grid-cols-2 gap-2 p-3">
          <span>
            {purchase ? 'Purchase Invoice No.' : 'Invoice No.'}
            <strong className="block">{number}</strong>
          </span>
          <span>
            {purchase ? 'Purchase Invoice Date' : 'Invoice Date'}
            <strong className="block">{invoice ? dateLabel.format(new Date(invoice.date)) : '—'}</strong>
          </span>
        </div>
        {purchase && invoice.dueDate && (
          <p className="col-start-2 px-3 pb-2">
            Due Date <strong>{dateLabel.format(new Date(invoice.dueDate))}</strong>
          </p>
        )}
        <div className="col-span-2 border-t border-border p-3">
          <div className="text-xs text-ink-muted">{purchase ? 'BILL FROM' : 'BILL TO'}</div>
          <strong>{invoice?.partyNameSnapshot}</strong>
          {invoice?.partyAddressSnapshot && (
            <p className="whitespace-pre-line">{invoice.partyAddressSnapshot}</p>
          )}
        </div>
      </div>
      <div className="invoice-document-lines overflow-x-auto">
        <WorkspaceTable
          embedded
          tableClassName={
            (purchase ? 'quote-document-table ' : '') +
            'w-full min-w-[510px] border-collapse text-left [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2'
          }
          headClassName="bg-amber-50"
          header={
            <tr>
              {['No.', 'Items', 'HSN', 'Quantity', 'Price/Item', 'Discount', 'Total'].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          }
          footClassName="bg-amber-50"
          footer={
            <tr>
              <th colSpan={6}>Total</th>
              <td>{formatINR(amount)}</td>
            </tr>
          }
        >
          {invoice
            ? invoice.lines.map((line, index) => (
                <tr key={line.id}>
                  <td>{index + 1}</td>
                  <td>
                    {line.nameSnapshot}
                    {line.batchSnapshots?.map((batch) => (
                      <small key={batch.batchId} className="block">
                        Batch: {batch.number}
                        {batch.expiresOn ? ' · Exp ' + batch.expiresOn : ''}
                        {purchase && batch.manufacturedOn ? ' · Mfg ' + batch.manufacturedOn : ''}
                      </small>
                    ))}
                    {line.serialNumbersSnapshot?.length ? (
                      <small className="block">
                        Serials: {line.serialNumbersSnapshot.map((serial) => serial.number).join(', ')}
                      </small>
                    ) : null}
                  </td>
                  <td>{line.hsnSnapshot ?? '—'}</td>
                  <td>
                    {formatQty(line.qtyMilli)} {line.unitSnapshot}
                  </td>
                  <td>{formatINR(line.ratePaise)}</td>
                  <td>{formatINR(line.discountPaise)}</td>
                  <td>{formatINR(line.totalPaise)}</td>
                </tr>
              ))
            : null}
        </WorkspaceTable>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 border border-border p-3">
        <dt>Taxable Value</dt>
        <dd className="text-right">{formatINR(invoice?.totals.taxablePaise ?? amount)}</dd>
        <dt>Total Tax Amount</dt>
        <dd className="text-right">{formatINR(tax)}</dd>
        <dt className="font-semibold">Invoice Amount</dt>
        <dd className="text-right font-semibold">{formatINR(amount)}</dd>
      </dl>
      {invoice?.pricing && (
        <dl className="mt-3 grid grid-cols-2 gap-2 border border-border p-3">
          <dt>Invoice discount</dt>
          <dd className="text-right">{formatINR(invoice.pricing.invoiceDiscountPaise)}</dd>
          {invoice.pricing.additionalCharges.map((charge) => (
            <div key={charge.id} className="col-span-2 flex justify-between">
              <dt>{charge.name} (including tax)</dt>
              <dd>{formatINR(charge.totalPaise)}</dd>
            </div>
          ))}
          <dt>Round off</dt>
          <dd className="text-right">{formatINR(invoice.totals.roundOffPaise)}</dd>
        </dl>
      )}
      {invoice?.shippingAddressSnapshot && (
        <div className="mt-3 border border-border p-3">
          <strong>Ship To: {invoice.shippingAddressSnapshot.name}</strong>
          <p>
            {[
              invoice.shippingAddressSnapshot.address,
              invoice.shippingAddressSnapshot.city,
              invoice.shippingAddressSnapshot.pincode,
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
      )}
      {invoice?.note && <p className="mt-3 whitespace-pre-line">{invoice.note}</p>}
    </article>
  )
}
