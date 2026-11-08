import { AuthRegistration } from '@pos/ui/auth/screens'
import { BRAND } from '../config'
import { desktopAuth } from '../platform/auth'

export default function CreateAccount() {
  return <AuthRegistration brand={BRAND} actions={desktopAuth} />
}
