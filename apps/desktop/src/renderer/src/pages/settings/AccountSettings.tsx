import { ConnectedAccountSettings } from '@pos/ui/account-settings'
import { useAuth } from '@pos/ui/auth'
import { desktopOnlineClient } from '../../platform/online'
import { RefreshBusinessAccess } from '../../components/auth/RefreshBusinessAccess'
export default function AccountSettings() {
 const {context}=useAuth(); if(!context)return null;const client=desktopOnlineClient(context,'account');
 return <><RefreshBusinessAccess /><ConnectedAccountSettings userId={context.userId} load={async () => (await client.profile()).profile} save={async input => (await client.updateProfile(input)).profile} /></>;
}
