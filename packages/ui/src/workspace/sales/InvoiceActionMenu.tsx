import { CircleX, Copy, FileMinus, History, Pencil, Trash2 } from 'lucide-react'
import { generatePath } from 'react-router-dom'
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx'
import {
  CREATE_CREDIT_NOTE_PATH,
  CREATE_PURCHASE_DEBIT_NOTE_PATH,
  CREATE_PURCHASE_INVOICE_PATH,
  CREATE_SALES_INVOICE_PATH,
  PURCHASE_INVOICE_DETAIL_PATH,
} from './routes.ts'

export function InvoiceActionMenu({
  id,
  number,
  purchase,
  cancelled,
  allowReturn = true,
  onLifecycle,
}: {
  id: string
  number: string
  purchase: boolean
  cancelled: boolean
  allowReturn?: boolean
  onLifecycle: (mode: 'cancel' | 'delete') => void
}) {
  const editor = generatePath(
    (purchase ? CREATE_PURCHASE_INVOICE_PATH : CREATE_SALES_INVOICE_PATH) + '/:invoiceId',
    { invoiceId: id },
  )
  const history = purchase
    ? generatePath(PURCHASE_INVOICE_DETAIL_PATH, { invoiceId: id }) + '/history'
    : '/app/reports/audit-voucher/' + encodeURIComponent(id)
  const returnPath =
    (purchase ? CREATE_PURCHASE_DEBIT_NOTE_PATH : CREATE_CREDIT_NOTE_PATH) +
    '?' +
    new URLSearchParams({ convertible_id: id })
  const returnLabel = purchase ? 'Issue Debit Note' : 'Issue Credit Note'
  const returnIcon = <FileMinus size={16} />
  const returnAction: ActionMenuItem =
    purchase && (cancelled || !allowReturn)
      ? {
          label: returnLabel,
          icon: returnIcon,
          disabled: true,
          disabledReason: cancelled
            ? 'This invoice is cancelled'
            : 'Only the current owner can issue a debit note',
        }
      : { label: returnLabel, icon: returnIcon, to: returnPath }
  return (
    <ActionMenu
      label={'Actions for invoice ' + number}
      menuWidth={190}
      menuHeight={290}
      menuClassName="[&>button]:py-3 [&>a]:py-3"
      actions={[
        { label: 'Edit', icon: <Pencil size={16} />, to: editor },
        {
          label: 'Edit History',
          icon: <History size={16} />,
          to: history,
          ...(purchase ? {} : { state: { salesInvoice: true } }),
        },
        { label: 'Duplicate', icon: <Copy size={16} />, to: editor + '?mode=duplicate' },
        returnAction,
        ...(!purchase
          ? [{ label: 'Cancel Invoice', icon: <CircleX size={16} />, onClick: () => onLifecycle('cancel') }]
          : []),
        { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onClick: () => onLifecycle('delete') },
      ]}
    />
  )
}
