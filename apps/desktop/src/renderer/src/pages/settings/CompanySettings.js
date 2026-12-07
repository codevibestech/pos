import { jsx as _jsx } from "react/jsx-runtime";
import { ConnectedCompanySettings } from '@pos/ui/business-settings';
import { desktopAuth } from '../../platform/auth';
export default function CompanySettings() {
    return _jsx(ConnectedCompanySettings, { source: desktopAuth });
}
