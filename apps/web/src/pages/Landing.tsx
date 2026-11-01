import { LandingView, LoginDrawer, useAppStore, useMockAuthAdapter } from '@pos/ui'
import { BRAND } from '../config'

export default function Landing() {
  const currentUser = useAppStore((state) => state.currentUser)
  const auth = useMockAuthAdapter()
  return <LandingView brand={BRAND} currentUser={currentUser} renderLogin={(props) => <LoginDrawer {...props} auth={auth} />} />
}
