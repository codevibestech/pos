export { Drawer } from "./components/Drawer.tsx";
export { Toaster } from "./components/Toaster.tsx";
export { LoginDrawer, OrDivider } from "./components/auth/LoginDrawer.tsx";
export { OtpFields } from "./components/auth/OtpFields.tsx";
export { PasswordField } from "./components/auth/PasswordField.tsx";
export { QrLoginPanel } from "./components/auth/QrLoginPanel.tsx";
export { authFieldClass, authFieldLabelClass } from "./components/auth/fieldStyles.ts";

export { usePhoneField } from "./hooks/usePhoneField.ts";
export { useOtpStep, DEMO_OTP } from "./hooks/useOtpStep.ts";
export { usePasswordSetup } from "./hooks/usePasswordSetup.ts";

export { useAppStore } from "./store/appStore.ts";
export { useMockAuthStore } from "./store/mockAuthStore.ts";
export { useToastStore, toast } from "./store/toastStore.ts";
export type { Toast, ToastKind } from "./store/toastStore.ts";

export type { UserRole, Permission, PermissionState, UserProfile } from "./types.ts";
export { SearchSelect } from "./components/SearchSelect.tsx";
export { KeyboardShortcuts } from "./components/KeyboardShortcuts.tsx";
export { MultiSelect } from "./components/MultiSelect.tsx";
export { useImagePreview } from "./hooks/useImagePreview.ts";
export { Modal } from "./components/Modal.tsx";
export { UnsavedChangesDialog } from "./components/UnsavedChangesDialog.tsx";
export { ActionMenu } from "./components/ActionMenu.tsx";
export { DescriptionSelect } from "./components/DescriptionSelect.tsx";
export { ConfirmationDialog } from "./components/ConfirmationDialog.tsx";
export { UserRolesDialog } from "./components/UserRolesDialog.tsx";
export { PREVIEW_USER_ROLE_OPTIONS } from "./referenceUserRoles.ts";
export { useUnsavedClose } from "./hooks/useUnsavedClose.tsx";
export { UnsavedNavigation } from "./components/UnsavedNavigation.tsx";

// Shared presentation; route composition and platform adapters remain in each app.
export { default as LandingView } from './workspace/Landing.tsx';
export { default as CreateAccountView } from './workspace/CreateAccount.tsx';
export { default as DashboardView } from './workspace/Dashboard.tsx';
export { default as PartiesView } from './workspace/Parties.tsx';
export { default as PartyDetailsView } from './workspace/parties/PartyDetails.tsx';
export { default as AccountSettingsView } from './workspace/settings/AccountSettings.tsx';
export { default as CompanySettingsView } from './workspace/settings/CompanySettings.tsx';
export { default as InvoiceSettingsView } from './workspace/settings/invoice/InvoiceSettings.tsx';
export { default as ManageUsersView } from './workspace/settings/ManageUsers.tsx';
export { default as TallyExportView } from './workspace/settings/TallyExport.tsx';
export { default as AuditVoucherView } from './workspace/reports/AuditVoucher.tsx';
export { default as PartyOutstandingView } from './workspace/reports/PartyOutstanding.tsx';
export { default as ItemReportByPartyView } from './workspace/reports/ItemReportByParty.tsx';
export { default as AgeingReportView } from './workspace/reports/AgeingReport.tsx';
export { MainSidebar, SettingsSidebar } from './workspace/layout/Sidebar.tsx';
export { WorkspaceNavigation } from './workspace/layout/WorkspaceNavigation.tsx';
export { useFormValidation } from './hooks/useFormValidation.ts';
export type { SidebarProps } from './workspace/layout/Sidebar.tsx';
export { WorkspaceUIProvider } from './workspace/WorkspaceUI.tsx';
export type { WorkspaceUIAdapter } from './workspace/WorkspaceContext.ts';
export { usePreviewWorkspace } from './workspace/usePreviewWorkspace.ts';
export { useMockAuthAdapter } from './workspace/authAdapter.ts';
export type { AuthUIAdapter } from './workspace/authAdapter.ts';
export type { AccountPreview, SettingsPreview, PartyRow, WorkspaceUser, UserInput, NewBusinessInput, TallyExportInput, ActivityRow, VoucherLine, BillingPayment, ActionResult } from './workspace/types.ts';
