import { PrintSettingsView } from '@pos/ui'
import { useAuth } from '../../platform/AuthProvider'

export default function PrintSettings() {
  const { context, session } = useAuth()
  const business = session?.businesses.find(row => row.id === context?.businessId)
  return <PrintSettingsView key={business?.id ?? 'account'} businessName={business?.name ?? 'My Business'} />
}
