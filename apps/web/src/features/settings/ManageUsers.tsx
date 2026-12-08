import { CAReportsSharingView, LoadingSpinner, ManageUsersView } from '@pos/ui'
import { useAuth } from '../auth/AuthProvider.tsx'
import { readBusiness, sessionController } from '../auth/session.ts'
import { userInvitationLink } from '../auth/userInvitationLink.ts'
import { guardInvitationLinks } from '@pos/api-client'

export default function ManageUsers() {
  const auth = useAuth()
  const { userId, businessId } = auth.context ?? {}
  if (!userId || !businessId) return <LoadingSpinner label="Loading business" />

  return <ManageUsersView integration={{
    scope: `${userId}:${businessId}`,
    businessName: auth.session?.businesses.find((business) => business.id === businessId)?.name ?? 'Selected business',
    read: (work) => readBusiness({ userId, businessId }, (api) => work(api.manageUsers)),
    write: (work) => sessionController.withBusiness(userId, businessId, (api) => work(guardInvitationLinks(api.manageUsers, userInvitationLink))),
    invitationLink: userInvitationLink,
  }} />
}

export function WebCAReportsSharing() {
  const { context } = useAuth()
  const manageUsersHref = '/app/settings/users'
  return <CAReportsSharingView manageUsersHref={manageUsersHref}
    addCAHref={context?.role === 'owner' ? `${manageUsersHref}?invite=ca` : undefined} />
}
