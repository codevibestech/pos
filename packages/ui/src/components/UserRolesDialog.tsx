import { WorkspaceTable } from "./WorkspaceTable.tsx";
import { Bike, BriefcaseBusiness, Handshake, Package, UserRound, Wallet } from "lucide-react";
import { Modal } from "./Modal.tsx";
import { REFERENCE_ROLE_COLUMNS, REFERENCE_ROLE_MATRIX } from "../referenceUserRoles.ts";

const icons = [BriefcaseBusiness, Bike, Package, Handshake, UserRound, Wallet];

export function UserRolesDialog({ onClose, referenceOnly = false }: { onClose: () => void; referenceOnly?: boolean }) {
  return <Modal title="User Roles" onClose={onClose} className="user-roles-dialog">
    {referenceOnly && <p className="px-4 py-2 text-sm">Reference permissions. POS currently limits user management to the business owner.</p>}
    <div className="user-roles-scroll" tabIndex={0} aria-label="User role permissions reference">
      <WorkspaceTable
        embedded
        caption="Reference-app permission display only. Not the POS authorization model. Only rows visible in the supplied screenshots are included."
        header={<tr><th scope="col">Features</th><th scope="col">Permissions</th>{REFERENCE_ROLE_COLUMNS.map((role, index) => { const Icon = icons[index]; return <th scope="col" key={role}><span>{role}{Icon && <Icon size={35} strokeWidth={1.4} aria-hidden="true" />}</span></th> })}</tr>}
      >
        {REFERENCE_ROLE_MATRIX.map((group) => group.rows.map((row, index) => <tr key={`${group.feature}-${index}`}>
          {index === 0 && <th scope="rowgroup" rowSpan={group.rows.length}>{group.feature}{group.detail && <small>{group.detail}</small>}</th>}
          <th scope="row">{row.permission}</th>{row.cells.map((cell, column) => <td key={column} className={cell === 'YES' ? 'role-reference-yes' : cell === 'NO' ? '' : 'role-reference-conditional'}>{cell}</td>)}
        </tr>))}
      </WorkspaceTable>
    </div>
  </Modal>;
}
