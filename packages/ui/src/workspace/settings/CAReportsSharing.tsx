import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { Modal } from "../../components/Modal.tsx";
import { Switch } from "../../components/Switch.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import "./add-user-dialog.css";
import "./manage-users.css";

export function CAReportsSharingView({ manageUsersHref, addCAHref }: {
  manageUsersHref: string;
  addCAHref?: string | undefined;
}) {
  const [detailsOpen, setDetailsOpen] = useState(true);
  return (
    <section className="manage-users" aria-labelledby="ca-reports-title">
      <WorkspaceHeader className="manage-users-header" headingClassName="manage-users-heading"
        title="CA Reports Sharing" titleId="ca-reports-title"
        leading={<WorkspaceBackButton to={manageUsersHref} label="Back to Manage Users" />}
        actions={<Button type="button" variant="primary" disabled>Save Changes</Button>} />
      <div className="manage-users-body">
        <section className="ca-report-settings" aria-labelledby="ca-report-settings-title">
          <h2 id="ca-report-settings-title">Settings</h2>
          <label className="ca-report-toggle">
            <span>Enable Sharing</span>
            <Switch disabled aria-describedby="ca-report-unavailable" />
          </label>
          <p id="ca-report-unavailable">Monthly GSTR report delivery is currently unavailable.</p>
          <Button type="button" variant="neutral" onClick={() => setDetailsOpen(true)}>CA Details</Button>
        </section>
      </div>
      {detailsOpen && <Modal title="CA Details" className="add-user-dialog" onClose={() => setDetailsOpen(false)}>
        <div className="add-user-form add-user-form--compact">
          <div className="add-user-fields" aria-describedby="ca-report-details-unavailable">
            <label>
              <span className="outlined-field-caption" data-persistent>CA Name</span>
              <FormInput disabled />
            </label>
            <label>
              <span className="outlined-field-caption" data-persistent>CA WhatsApp Number</span>
              <FormInput type="tel" disabled />
            </label>
            <label>
              <span className="outlined-field-caption" data-persistent>CA Email ID (Optional)</span>
              <FormInput type="email" disabled />
            </label>
          </div>
          <p id="ca-report-details-unavailable" className="add-user-role-note">
            Report recipients can be configured once scheduled delivery is available.
          </p>
          <footer className="add-user-footer ca-report-details-actions">
            {addCAHref && <Link className="pos-action-button pos-action-button--neutral" to={addCAHref}>Add Your CA</Link>}
            <Button type="button" disabled>Save Details</Button>
          </footer>
        </div>
      </Modal>}
    </section>
  );
}
