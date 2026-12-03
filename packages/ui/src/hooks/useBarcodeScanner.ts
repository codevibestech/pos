import { useEffect, useRef, type RefObject } from 'react'

const MAX_KEY_INTERVAL_MS = 35

export function useBarcodeScanner(onScan: (barcode: string) => void, enabled = true, input?: RefObject<HTMLInputElement | null>): void {
  const onScanRef = useRef(onScan)

  useEffect(() => {
    onScanRef.current = onScan
  }, [onScan])

  useEffect(() => {
    if (!enabled) return
    let buffer = ''
    let lastKeyTime = 0

    const handleKeyDown = (event: KeyboardEvent) => {
      if (input && event.target !== input.current) {
        buffer = ''
        lastKeyTime = 0
        return
      }
      const now = performance.now()

      if (event.key === 'Enter') {
        if (buffer.length > 0 && now - lastKeyTime < MAX_KEY_INTERVAL_MS) {
          event.preventDefault()
          event.stopPropagation()
          onScanRef.current(buffer)
        }
        buffer = ''
        lastKeyTime = 0
        return
      }

      if (event.key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey) {
        buffer = ''
        lastKeyTime = 0
        return
      }

      buffer = lastKeyTime === 0 || now - lastKeyTime >= MAX_KEY_INTERVAL_MS ? event.key : buffer + event.key
      lastKeyTime = now
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [enabled, input])
}
