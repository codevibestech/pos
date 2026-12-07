import { jsx as _jsx } from "react/jsx-runtime";
import { AuthRegistration } from '@pos/ui/auth/screens';
import { BRAND } from '../config';
import { desktopAuth } from '../platform/auth';
export default function CreateAccount() {
    return _jsx(AuthRegistration, { brand: BRAND, actions: desktopAuth });
}
