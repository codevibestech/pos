export const USER_INVITATION_ROUTE = '/accept-user-invitation/:id'

export function userInvitationLink(id: string, token: string) {
  const path = USER_INVITATION_ROUTE.replace(':id', encodeURIComponent(id))
  const link = new URL(path, window.location.origin)
  link.hash = new URLSearchParams({ token }).toString()
  return link.href
}
