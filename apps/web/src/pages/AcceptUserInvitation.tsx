import { useLocation, useParams } from 'react-router-dom'
import { UserInvitationScreen } from '@pos/ui/auth'
import { sessionController } from '../platform/session'

export default function AcceptUserInvitation() {
  const { id } = useParams()
  const { hash } = useLocation()
  const token = new URLSearchParams(hash.slice(1)).get('token')

  return <UserInvitationScreen id={id} token={token} platform="web" operations={{
    ...sessionController,
    accept: (userId, invitationId, input) => sessionController.withAccount(userId, async (api) => {
      const { member } = await api.manageUsers.accept(invitationId, input)
      return member.businessId
    }),
    openBusiness: (userId, businessId) => sessionController.switchBusiness(businessId, userId),
  }} />
}
