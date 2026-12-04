import { Settings } from "lucide-react";
import { IconButton } from "../../components/Button.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";

export function StaffRosterHeader({ preview, settingsReady, onSettings }: {
  preview: boolean;
  settingsReady: boolean;
  onSettings: () => void;
}) {
  return (
    <WorkspaceHeader
      className="staff-header"
      titleId="staff-title"
      title="Staff Attendance and Payroll"
      groupHeading
      badge={preview && <span className="staff-preview-badge">Session preview</span>}
      actionsClassName="staff-header-actions"
      actions={
        <IconButton
          type="button"
          title="Attendance Settings"
          aria-label="Attendance Settings"
          disabled={!settingsReady}
          onClick={onSettings}
        >
          <Settings size={17} />
        </IconButton>
      }
    />
  );
}
