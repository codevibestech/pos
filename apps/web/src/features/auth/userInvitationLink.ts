import { userInvitationUrl } from '@pos/api-client';
export { USER_INVITATION_ROUTE } from '@pos/contracts';
export const userInvitationLink = (id: string, token: string) => userInvitationUrl(window.location.origin, id, token);
