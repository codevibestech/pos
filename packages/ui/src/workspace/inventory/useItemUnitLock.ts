import { useEffect, useState } from 'react'
import type { InventoryIntegration, InventoryItem } from './InventoryIntegration.ts'

export const itemUnitLockHint = 'Unit cannot be changed after item has been added to an invoice or its stock has been changed.'

export function useItemUnitLock(item: InventoryItem | undefined, readActivity: InventoryIntegration['readItemActivity']) {
  const [verifiedUnusedId, setVerifiedUnusedId] = useState<string>()
  const id = item?.id

  useEffect(() => {
    if (!id || !readActivity) return
    let current = true
    setVerifiedUnusedId(undefined)
    void readActivity(id).then(hasActivity => {
      if (current && !hasActivity) setVerifiedUnusedId(id)
    }, () => {})
    return () => { current = false }
  }, [id, readActivity])

  return Boolean(item && item.id !== verifiedUnusedId)
}
