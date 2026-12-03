import type { WorkspaceUser } from '../types.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import AddUserDialog from './AddUserDialog.tsx'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { useSearchParams } from 'react-router-dom'
import UserActivities from './UserActivities.tsx'
import { useRef, useState } from 'react'
import { Activity, ArrowDownUp, CircleHelp, Search, Trash2, Users, X } from 'lucide-react'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { UserRolesDialog } from '../../components/UserRolesDialog.tsx'

import './manage-users.css'
import { FormInput } from '../../components/FormControls.tsx'

export default function ManageUsersView() {
  const [rolesOpen, setRolesOpen] = useState(false)
  const [addUserOpen, setAddUserOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<WorkspaceUser | null>(null)
  const [deletingUser, setDeletingUser] = useState<WorkspaceUser | null>(null)
  const businessPreview = useWorkspaceUI()
  const action = useUIAction()
  const [params, setParams] = useSearchParams()
  const activitiesSelected = params.get('selected') === 'user_activity'
  const selectView = (activities: boolean) => {
    setParams((current) => { const next = new URLSearchParams(current); if (activities) next.set('selected', 'user_activity'); else next.delete('selected'); return next })
    setQuery(''); setSearchOpen(false)
  }
  const { currentUser } = useWorkspaceUI()
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [ascending, setAscending] = useState(true)
  const [sortEnabled, setSortEnabled] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const users = businessPreview.users
  const filtered = users.filter((user) => `${user.name} ${user.phone} ${user.roleLabel} ${user.status}`.toLowerCase().includes(query.trim().toLowerCase()))
  const visible = sortEnabled ? [...filtered].sort((first, second) => first.name.localeCompare(second.name) * (ascending ? 1 : -1)) : filtered


  const searchControl = <div className="manage-users-search">
        <button type="button" aria-label={searchOpen ? 'Close search' : activitiesSelected ? 'Search activities' : 'Search users'} aria-expanded={searchOpen} onClick={() => { setSearchOpen((current) => !current); setQuery(''); if (!searchOpen) requestAnimationFrame(() => searchRef.current?.focus()) }}>{searchOpen ? <X size={17} /> : <Search size={17} />}</button>
        {searchOpen && <FormInput ref={searchRef} aria-label={activitiesSelected ? 'Search activities' : 'Search users'} placeholder={activitiesSelected ? 'Search activities' : 'Search name, mobile or role'} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setSearchOpen(false); setQuery('') } }} />}
      </div>

  return <section className="manage-users" aria-labelledby="manage-users-title">
    <header className="manage-users-header"><div className="manage-users-heading"><h1 id="manage-users-title">Manage Users</h1>{businessPreview.preview && <span>Preview</span>}</div><div className="manage-users-role-help"><button type="button" aria-label="User Role Permissions" aria-haspopup="dialog" aria-describedby="user-role-permissions-tooltip" onClick={() => setRolesOpen(true)}><CircleHelp size={17} /></button><span id="user-role-permissions-tooltip" role="tooltip">User Role Permissions</span></div></header>
    <div className="manage-users-body">
      <div className="manage-users-stats"><button type="button" aria-pressed={!activitiesSelected} onClick={() => selectView(false)} className={`manage-users-stat ${!activitiesSelected ? 'manage-users-stat-selected' : ''}`}><span className="manage-users-stat-label"><Users size={16} />Number of Users</span><strong>{users.length}</strong></button><button type="button" aria-pressed={activitiesSelected} onClick={() => selectView(true)} className={`manage-users-stat ${activitiesSelected ? 'manage-users-stat-selected' : ''}`}><span className="manage-users-stat-label"><Activity size={16} />Activities Performed</span><span className="manage-users-stat-bottom"><strong>{businessPreview.activities.length}</strong><span>Last 30 Days</span></span></button></div>
      {!activitiesSelected && <div className="manage-users-toolbar">{searchControl}<div className="manage-users-actions"><button type="button" onClick={() => setAddUserOpen(true)}>Add Your CA</button><button className="manage-users-add" type="button" onClick={() => setAddUserOpen(true)}>Add New User</button></div></div>}
      {activitiesSelected ? <UserActivities query={query} users={users} searchControl={searchControl} /> : <div className="manage-users-table-wrap" role="region" aria-label="Business users table, scroll horizontally for more columns" tabIndex={0}><table className="manage-users-table"><caption className="sr-only">Sample business users</caption><thead><tr><th scope="col" aria-sort={sortEnabled ? ascending ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => { setSortEnabled(true); setAscending((current) => sortEnabled ? !current : true) }}>User Name<ArrowDownUp size={14} /></button></th><th scope="col">Mobile Number</th><th scope="col">Role Type</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{visible.map((user) => <tr key={user.id}><td>{user.name}</td><td>{user.phone}</td><td>{user.roleLabel}</td><td>{user.status && <span className="manage-users-joined">{user.status}</span>}</td><td>{!user.admin && <ActionMenu label={`Actions for ${user.name}`} actions={[{ label: 'Edit User', onClick: () => setEditingUser(user) }, { label: 'Delete User', onClick: () => setDeletingUser(user), danger: true }]} />}</td></tr>)}</tbody></table>{!visible.length && <p className="manage-users-empty" role="status">No users found. Try a different search.</p>}</div>}
    </div>
    {rolesOpen && <UserRolesDialog onClose={() => setRolesOpen(false)} />}
    {editingUser && <AddUserDialog businessName={businessPreview.saved?.draft.name ?? currentUser?.name ?? 'My Business'} editingUser={editingUser} onClose={() => setEditingUser(null)} onSave={async (updated) => {
      if (await businessPreview.updateUser(editingUser.id, updated) === false) return false
      setEditingUser(null)
      return true
    }} />}
    {deletingUser && <ConfirmationDialog title="Are you sure you want to delete this role?" description="Once deleted, user will not be able to access your business" icon={<Trash2 size={56} strokeWidth={1.8} />} pending={action.pending} confirmLabel="Yes, Delete" onClose={() => { if (!action.pending) setDeletingUser(null) }} onConfirm={() => { void action.run(async () => {
      if (await businessPreview.deleteUser(deletingUser.id) === false) return false
      setDeletingUser(null)
      return true
    }, deletingUser) }} />}
    {addUserOpen && <AddUserDialog businessName={businessPreview.saved?.draft.name ?? currentUser?.name ?? 'My Business'} onClose={() => setAddUserOpen(false)} onSave={async (user) => {
      if (await businessPreview.addUser(user) === false) return false
      setAddUserOpen(false)
      setQuery('')
      return true
    }} />}
  </section>
}
