import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@pos/ui/auth'
import {
  Button, ContentSkeleton, OnlineOrderQuotationView, OnlineOrdersView, WorkspaceTitle, createLiveMerchantOrders,
  useUIAction, type OnlineOrdersIntegration, type OnlineOrdersRun,
} from '@pos/ui'
import { ONLINE_ORDER_QUOTATION_PATH, ONLINE_ORDERS_PATH, type LocalWorkspaceScope } from '@pos/contracts'
import { desktopAuth } from '../platform/auth'
import { desktopOnlineStore, desktopWebOrigin } from '../platform/onlineStore'

export const ONLINE_ORDER_CONVERT_PATH = '/app/home/vouchers/quotation/create'

/** Merchant Online Orders on desktop: Web's shared screens over the desktop online-store bridge. */
export default function OnlineOrders(props: { settingsPage?: boolean; quotationPage?: boolean; historyPage?: boolean }) {
  const { context } = useAuth()
  if (!context?.businessId) return null
  const scope = { userId: context.userId, businessId: context.businessId }
  return <ScopedOnlineOrders key={scope.userId + ':' + scope.businessId} scope={scope} {...props} />
}

function ScopedOnlineOrders({ scope, settingsPage = false, quotationPage = false, historyPage = false }: {
  scope: LocalWorkspaceScope; settingsPage?: boolean; quotationPage?: boolean; historyPage?: boolean
}) {
  const { context, session } = useAuth()
  const navigate = useNavigate(), location = useLocation(), { orderId = '' } = useParams()
  const cache = useQueryClient()
  const isSettings = settingsPage || location.pathname.endsWith('/general-settings')
  const businessName = session?.businesses.find(row => row.id === scope.businessId)?.name ?? 'My Business'
  const owner = context?.role === 'owner'
  const [cachedAt, setCachedAt] = useState<string | null>(null)
  const [generation, setGeneration] = useState(0)
  const store = useMemo(() => desktopOnlineStore(scope, setCachedAt), [scope.userId, scope.businessId])
  const pending = useQuery({
    queryKey: ['online-store-pending', scope.userId, scope.businessId],
    queryFn: () => store.pending(),
  })
  const profile = useQuery({
    queryKey: ['online-store-business', scope.userId, scope.businessId],
    enabled: isSettings || quotationPage,
    queryFn: () => desktopAuth.businessProfile(scope.businessId),
  })
  const businessPhone = profile.data?.business.phone ?? null
  const settingsPhone = isSettings ? businessPhone : null
  const recovery = useUIAction()
  const [recoveryError, setRecoveryError] = useState('')
  const client = useMemo<OnlineOrdersIntegration>(() => {
    const run: OnlineOrdersRun = work => work(store.api)
    const origin = desktopWebOrigin()
    return {
      ...createLiveMerchantOrders(run, run, scope.userId + ':' + scope.businessId + ':' + generation, settingsPhone, {
        settings: async input => {
          const result = await store.write({ kind: 'settings', input })
          if (!('onlineStore' in result)) throw new Error('Unexpected store settings response.')
          return result
        },
        cancel: async (id, input) => { await store.write({ kind: 'cancel', id, input }); void pending.refetch() },
      }),
      storeBase: origin ? origin + '/store/' : null,
      quotationLink: id => origin ? origin + ONLINE_ORDER_QUOTATION_PATH + '/' + id : null,
    }
  }, [store, settingsPhone, generation])
  const offline = cachedAt && <p role="status" className="oo-panel">
    Offline: showing Online Orders saved {new Date(cachedAt).toLocaleString('en-IN')}. Cancelling, converting and store-settings changes need a connection.
  </p>
  const canWrite = owner && !cachedAt
  if (pending.isError) return <section className="oo-panel"><p role="alert">Could not read pending online-store recovery. Local data was retained.</p>
    <Button onClick={() => void pending.refetch()}>Retry</Button></section>
  if (!pending.data) return <ContentSkeleton label="Loading Online Orders" />
  if (pending.data.attempt) return <section className="oo-panel">
    <WorkspaceTitle>Recover online-store action</WorkspaceTitle>
    <p>An earlier action has an unconfirmed result. Retry the original request.</p>
    {recoveryError && <p role="alert">{recoveryError}</p>}
    <Button disabled={recovery.pending} pending={recovery.pending} onClick={() => void recovery.run(async () => {
      try {
        setRecoveryError('')
        await store.recover()
        await Promise.all([pending.refetch(), cache.invalidateQueries({ queryKey: ['online-order-conversion', scope.userId, scope.businessId] })])
        setGeneration(value => value + 1)
        return true
      } catch (failure) { setRecoveryError(failure instanceof Error ? failure.message : 'Could not recover the action.'); return false }
    }, pending.data!.attempt!)}>Retry original action</Button>
  </section>
  if (isSettings && !profile.data) {
    const unavailable = profile.isError
    return <section className="oo-panel">
      {unavailable ? <p role="alert">Could not load the business phone for store settings.</p> : <ContentSkeleton label="Loading store settings" />}
      {unavailable && <Button onClick={() => void profile.refetch()}>Retry</Button>}
    </section>
  }
  if (quotationPage) {
    const reserved = pending.data.reservations.find(row => row.orderId === orderId)
    return <>
      {offline}
      {reserved && <ReservedNumber number={reserved.number} canWrite={owner} release={async () => {
        await store.release(orderId); await pending.refetch()
      }} />}
      <OnlineOrderQuotationView client={client} canWrite={canWrite} orderId={orderId} businessName={businessName}
        businessPhone={businessPhone} backHref={ONLINE_ORDERS_PATH} convertHref={ONLINE_ORDER_CONVERT_PATH + '/' + orderId}
        conversion={false} historyPage={historyPage} />
    </>
  }
  return <>
    {offline}
    <OnlineOrdersView key={generation + location.pathname} client={client} canWrite={canWrite} settingsPage={isSettings}
      onOpenOrder={order => { void navigate(ONLINE_ORDER_QUOTATION_PATH + '/' + order.id) }} />
  </>
}

function ReservedNumber({ number, canWrite, release }: { number: string; canWrite: boolean; release: () => Promise<void> }) {
  const action = useUIAction()
  const [error, setError] = useState('')
  return <div role="status" className="oo-panel">
    <p>Invoice number {number} is held on this PC for converting this order. Converting again reuses it.</p>
    {error && <p role="alert">{error}</p>}
    <Button disabled={!canWrite || action.pending} pending={action.pending} onClick={() => void action.run(async () => {
      try { setError(''); await release(); return true }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not release the number.'); return false }
    }, { number })}>Release number</Button>
    <small> Releasing frees the number only if no later invoice used the series; otherwise it stays as a skipped number.</small>
  </div>
}
