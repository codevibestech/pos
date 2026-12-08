import { ManageUsersView, CAReportsSharingView } from '@pos/ui'
import { useAuth } from '@pos/ui/auth'
import { userInvitationUrl } from '@pos/api-client'
import { desktopOnlineClient } from '../../platform/online'

export default function ManageUsers() {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  const client = desktopOnlineClient(context, 'manageUsers')
  return <ManageUsersView integration={{ scope: context.userId + ':' + context.businessId,
    businessName: session?.businesses.find(row => row.id === context.businessId)?.name ?? 'Selected business',
    read: work => work(client), write: work => work(client),
    invitationLink: (id, token) => userInvitationUrl(import.meta.env.VITE_WEB_ORIGIN ?? '', id, token),
  }} />
}
export function DesktopCAReportsSharing() {
  const { context } = useAuth()
  return <CAReportsSharingView manageUsersHref="/app/settings/users" addCAHref={context?.role === 'owner' ? '/app/settings/users?invite=ca' : undefined} />
}
