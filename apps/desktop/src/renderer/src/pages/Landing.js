import { jsx as _jsx } from "react/jsx-runtime";
import { AuthLanding } from '@pos/ui/auth/screens';
import { BRAND } from '../config';
import { desktopAuth } from '../platform/auth';
export default function Landing() {
    return _jsx(AuthLanding, { brand: BRAND, actions: desktopAuth });
}
