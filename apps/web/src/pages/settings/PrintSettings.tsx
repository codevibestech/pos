import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PrintSettingsView } from '@pos/ui'
import { itemSettingsQueryKey } from '@pos/ui/inventory'
import { useAuth } from '../../platform/AuthProvider'
import { readBarcodePrintSettings, saveBarcodePrintSettings } from '../../platform/barcodePrintSettings'
import { readBusiness } from '../../platform/session'

function BusinessPrintSettings({ userId, businessId, businessName }: {
  userId: string
  businessId: string
  businessName: string
}) {
  const [initial] = useState(() => readBarcodePrintSettings(businessId))
  const itemSettings = useQuery({
    queryKey: itemSettingsQueryKey(userId + ':' + businessId),
    queryFn: () => readBusiness({ userId, businessId }, async api => (await api.itemSettings.current()).itemSettings),
    retry: false,
  })
  return <PrintSettingsView businessName={businessName} initial={initial}
    customFields={itemSettings.data?.values.customFields.filter(field => !field.archived) ?? []}
    customFieldsPending={itemSettings.isPending && !itemSettings.isPaused}
    customFieldsStatus={itemSettings.isError || itemSettings.isPaused ? 'Could not load custom item fields.' : undefined}
    onSave={settings => saveBarcodePrintSettings(businessId, settings)} />
}

export default function PrintSettings() {
  const { context, session } = useAuth()
  if (!context?.businessId) return <p className="p-6">Select a business to configure barcode printing.</p>
  const business = session?.businesses.find(row => row.id === context.businessId)
  return <BusinessPrintSettings key={context.userId + ':' + context.businessId}
    userId={context.userId} businessId={context.businessId} businessName={business?.name ?? 'My Business'} />
}
