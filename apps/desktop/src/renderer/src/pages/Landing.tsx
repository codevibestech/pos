import { AuthLanding } from '@pos/ui/auth/screens'
import { BRAND } from '../config'
import { desktopAuth } from '../platform/auth'

export default function Landing() {
  return <AuthLanding brand={BRAND} actions={desktopAuth} />
}
