import { ConnectedAccountSettings } from '@pos/ui/account-settings'
import { useAuth } from '../auth/AuthProvider.tsx'
import { sessionController } from '../auth/session.ts'
export default function AccountSettings() {
  const {context}=useAuth();
  return context ? <ConnectedAccountSettings userId={context.userId} load={() => sessionController.accountProfile(context.userId)} save={input => sessionController.saveAccountProfile(context.userId,input)} /> : null;
}
