import { AuthRegistration } from '@pos/ui/auth/screens';
import { BRAND } from '../config';
import { sessionController } from '../platform/session';

export default function CreateAccount() {
  return (
    <div className="web-auth-registration contents">
      <AuthRegistration brand={BRAND} actions={sessionController} platform="web" />
    </div>
  );
}
