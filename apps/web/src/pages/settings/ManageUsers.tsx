import { CAReportsSharingView, LoadingSpinner, ManageUsersView } from '@pos/ui'
import { useAuth } from '../../platform/AuthProvider'
import { readBusiness, sessionController } from '../../platform/session'
import { userInvitationLink } from '../../platform/userInvitationLink'

export default function ManageUsers() {
  const auth = useAuth()
  const { userId, businessId } = auth.context ?? {}
  if (!userId || !businessId) return <LoadingSpinner label="Loading business" />

  return <ManageUsersView integration={{
    scope: `${userId}:${businessId}`,
    businessName: auth.session?.businesses.find((business) => business.id === businessId)?.name ?? 'Selected business',
    read: (work) => readBusiness({ userId, businessId }, (api) => work(api.manageUsers)),
    write: (work) => sessionController.withBusiness(userId, businessId, (api) => work(api.manageUsers)),
    invitationLink: userInvitationLink,
  }} />
}

export function WebCAReportsSharing() {
  const { context } = useAuth()
  const manageUsersHref = '/app/settings/users'
  return <CAReportsSharingView manageUsersHref={manageUsersHref}
    addCAHref={context?.role === 'owner' ? `${manageUsersHref}?invite=ca` : undefined} />
}
