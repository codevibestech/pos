import { useNavigate } from 'react-router-dom';
import type { DeviceInput, LoginInput, RegisterInput } from '@pos/contracts';
import { useAuth } from './AuthProvider.tsx';

export interface AuthActions {
  login(input: LoginInput): Promise<unknown>;
  register(input: RegisterInput): Promise<unknown>;
  requestRegistrationOtp(phone: string): Promise<unknown>;
  requestOtp(phone: string): Promise<unknown>;
  verifyOtp(phone: string, code: string): Promise<unknown>;
}

const RESEND_COOLDOWN_SECONDS = 60;

/** Bind the shared forms to the app's session operations and router. */
export function useAuthActions(actions: AuthActions, destination: string, platform?: DeviceInput['platform']) {
  const auth = useAuth();
  const navigate = useNavigate();
  const finish = async () => {
    await auth.reload();
    void navigate(destination, { replace: true });
  };
  return {
    resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
    login: async (phone: string, password: string) => {
      await actions.login({ phone, password, platform }); await finish();
    },
    signup: async (input: RegisterInput) => {
      await actions.register({ ...input, platform }); await finish();
    },
    requestRegistrationOtp: actions.requestRegistrationOtp,
    requestOtp: actions.requestOtp,
    verifyOtp: async (phone: string, code: string) => {
      await actions.verifyOtp(phone, code); await finish();
    },
  };
}
