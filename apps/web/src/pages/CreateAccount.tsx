import { CreateAccountView, useMockAuthAdapter } from '@pos/ui'
import { useNavigate } from 'react-router-dom'
import { BRAND } from '../config'

export default function CreateAccount() {
  const navigate = useNavigate()
  const auth = useMockAuthAdapter()
  return <CreateAccountView brand={BRAND} auth={auth} onSuccess={() => { void navigate('/app/dashboard') }} />
}
