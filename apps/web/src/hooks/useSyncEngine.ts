import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { db } from '../db'
import type { Invoice } from '../types'

export interface SyncEngineOptions {
  endpoint?: string
}

export function useSyncEngine({ endpoint = '/api/invoices/sync' }: SyncEngineOptions = {}) {
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine)
  const [isSyncing, setIsSyncing] = useState(false)
  const isSyncingRef = useRef(false)

  const addPendingBill = useCallback(async (invoice: Invoice) => {
    await db.pendingInvoices.put({ ...invoice, syncStatus: 'PENDING_SYNC' })
  }, [])

  const syncPendingBills = useCallback(async () => {
    if (!isOnline || isSyncingRef.current) return

    isSyncingRef.current = true
    setIsSyncing(true)
    try {
      const pendingBills = await db.pendingInvoices.where('syncStatus').equals('PENDING_SYNC').toArray()
      for (const bill of pendingBills) {
        await axios.post(endpoint, bill)
        await db.pendingInvoices.update(bill.id, { syncStatus: 'SYNCED' })
      }
    } finally {
      isSyncingRef.current = false
      setIsSyncing(false)
    }
  }, [endpoint, isOnline])

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  useEffect(() => {
    if (isOnline) void syncPendingBills()
  }, [isOnline, syncPendingBills])

  return { isOnline, isSyncing, addPendingBill, syncPendingBills }
}