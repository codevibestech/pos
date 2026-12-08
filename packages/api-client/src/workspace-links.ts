import { USER_INVITATION_ROUTE, uuidSchema } from '@pos/contracts';

export function workspaceWebUrl(origin: string, path: string) {
  if (!origin) throw new Error('Configure the public Web origin before opening or sharing Web links.');
  const base = new URL(origin);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || !path.startsWith('/') || path.startsWith('//'))
    throw new Error('Configure a valid HTTP(S) Web origin.');
  return new URL(path, base.origin).href;
}
export function userInvitationUrl(origin: string, id: string, token: string) {
  const link = new URL(workspaceWebUrl(origin, USER_INVITATION_ROUTE.replace(':id', uuidSchema.parse(id))));
  link.hash = new URLSearchParams({ token }).toString();
  return link.href;
}
