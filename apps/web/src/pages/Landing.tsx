import { AuthLanding } from '@pos/ui/auth/screens';
import { BRAND } from '../config';
import { sessionController } from '../platform/session';

export default function Landing() {
  return <AuthLanding brand={BRAND} actions={sessionController} platform="web" />;
}
