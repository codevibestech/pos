import { AuthLanding } from '@pos/ui/auth/screens';
import { BRAND } from '../config';
import { sessionController } from '../platform/session';

export default function Landing() {
  return (
    <div className="web-auth-login contents">
      <AuthLanding brand={BRAND} actions={sessionController} platform="web" />
    </div>
  );
}
