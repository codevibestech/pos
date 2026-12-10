import { useState } from 'react'
import { FileUp, ScanLine, Smartphone, X } from 'lucide-react'
import { Button, IconButton } from '../../components/Button.tsx'
import { FilePicker } from '../../components/FilePicker.tsx'
import { Modal } from '../../components/Modal.tsx'
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx'

const accepted = ['application/pdf', 'image/jpeg', 'image/png']
const maxSize = 5 * 1024 * 1024

export function IncompletePurchaseScans() {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const select = (next: File | undefined) => {
    if (!next) return
    const issue = !accepted.includes(next.type)
      ? 'Choose a PDF, JPG or PNG file.'
      : next.size === 0 || next.size > maxSize
        ? 'Choose a file between 1 byte and 5 MB.'
        : ''
    setError(issue)
    setFile(issue ? undefined : next)
  }
  return (
    <section className="grid min-h-full place-content-center gap-3 rounded-lg border border-border bg-white p-3 text-center">
      <WorkspaceHeader
        className="flex items-center justify-between gap-2"
        titleLevel={2}
        titleClassName="flex items-center gap-2 text-sm font-semibold"
        title={
          <>
            <ScanLine size={16} />
            Incomplete Scans
          </>
        }
      />
      <p className="max-w-md text-sm text-ink-muted">
        Review incomplete scans before saving them to All Invoices.
      </p>
      <FilePicker
        hidden
        accept={accepted.join(',')}
        aria-label="Choose a purchase bill"
        onFileChange={select}
      >
        {(open) => (
          <Button
            type="button"
            variant="neutral"
            onClick={open}
            className="min-w-0 justify-center whitespace-normal"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              select(event.dataTransfer.files[0])
            }}
          >
            <FileUp size={16} />
            Upload a Bill
          </Button>
        )}
      </FilePicker>
      <p className="text-xs text-ink-muted">PDF, JPG or PNG (up to 5 MB)</p>
      {file && (
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm" role="status">
            {file.name}
          </span>
          <IconButton
            type="button"
            aria-label="Remove selected file"
            title="Remove selected file"
            onClick={() => setFile(undefined)}
          >
            <X size={15} />
          </IconButton>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <p className="max-w-md text-xs text-ink-muted">
        Bill scanning is unavailable in POS. You can enter a purchase invoice manually.
      </p>
    </section>
  )
}

export function PurchasePhoneUpload({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Upload purchases from your phone" onClose={onClose}>
      <div className="pos-modal-content grid gap-3 p-4 text-sm">
        <Smartphone className="text-primary-deep" size={24} />
        <p>Phone upload requires a POS scan service. Enter the bill manually in this editor.</p>
        <Button type="button" variant="primary" className="justify-self-end" onClick={onClose}>
          Back to invoice
        </Button>
      </div>
    </Modal>
  )
}
