import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { sessionController } from './session';
import { AUTH_RESEND_COOLDOWN_SECONDS } from '../config';

/** Web routing/storage orchestration; portable HTTP and validation stay shared. */
export function useAuthActions(destination = '/app/dashboard') {
  const auth = useAuth();
  const navigate = useNavigate();
  const finish = async () => {
    await auth.reload();
    void navigate(destination, { replace: true });
  };
  return {
    resendCooldownSeconds: AUTH_RESEND_COOLDOWN_SECONDS,
    login: async (phone: string, password: string) => {
      await sessionController.login({ phone, password, platform: 'web' }); await finish();
    },
    signup: async (phone: string, password: string) => {
      await sessionController.register({ phone, password, platform: 'web' }); await finish();
    },
    requestOtp: sessionController.requestOtp,
    verifyOtp: async (phone: string, code: string) => {
      await sessionController.verifyOtp(phone, code); await finish();
    },
  };
}
