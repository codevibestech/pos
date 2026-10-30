import AddUserDialog from './AddUserDialog'
import { useBusinessSettingsPreview } from './BusinessSettingsPreview'
import { useSearchParams } from 'react-router-dom'
import UserActivities, { SAMPLE_ACTIVITY_COUNT } from './UserActivities'
import { useRef, useState } from 'react'
import { Activity, ArrowDownUp, CircleHelp, Search, Trash2, Users, X } from 'lucide-react'
import { ActionMenu, ConfirmationDialog, UserRolesDialog, toast, useAppStore } from '@pos/ui'
import './manage-users.css'

/** Presentation fixtures only. These labels do not grant API permissions. */
const SAMPLE_USERS = [
  { id: 'demo-partner-1', name: 'Aarav Sharma', phone: '••••••1234', roleLabel: 'Partner', status: 'Joined', admin: false },
  { id: 'demo-partner-2', name: 'Meera Patel', phone: '••••••5678', roleLabel: 'Partner', status: 'Joined', admin: false },
]

export default function ManageUsers() {
  const [rolesOpen, setRolesOpen] = useState(false)
  const [addUserOpen, setAddUserOpen] = useState(false)
  const [addedUsers, setAddedUsers] = useState<typeof SAMPLE_USERS>(SAMPLE_USERS)
  const [editingUser, setEditingUser] = useState<(typeof SAMPLE_USERS)[number] | null>(null)
  const [deletingUser, setDeletingUser] = useState<(typeof SAMPLE_USERS)[number] | null>(null)
  const nextPreviewUser = useRef(0)
  const businessPreview = useBusinessSettingsPreview()
  const [params, setParams] = useSearchParams()
  const activitiesSelected = params.get('selected') === 'user_activity'
  const selectView = (activities: boolean) => {
    setParams((current) => { const next = new URLSearchParams(current); if (activities) next.set('selected', 'user_activity'); else next.delete('selected'); return next })
    setQuery(''); setSearchOpen(false)
  }
  const currentUser = useAppStore((state) => state.currentUser)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [ascending, setAscending] = useState(true)
  const [sortEnabled, setSortEnabled] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const users = [{ id: 'demo-admin', name: currentUser?.name ?? 'My Business', phone: currentUser?.phone ?? '—', roleLabel: 'Admin', status: '', admin: true }, ...addedUsers]
  const filtered = users.filter((user) => `${user.name} ${user.phone} ${user.roleLabel} ${user.status}`.toLowerCase().includes(query.trim().toLowerCase()))
  const visible = sortEnabled ? [...filtered].sort((first, second) => first.name.localeCompare(second.name) * (ascending ? 1 : -1)) : filtered


  const searchControl = <div className="manage-users-search">
        <button type="button" aria-label={searchOpen ? 'Close search' : activitiesSelected ? 'Search activities' : 'Search users'} aria-expanded={searchOpen} onClick={() => { setSearchOpen((current) => !current); setQuery(''); if (!searchOpen) requestAnimationFrame(() => searchRef.current?.focus()) }}>{searchOpen ? <X size={17} /> : <Search size={17} />}</button>
        {searchOpen && <input ref={searchRef} aria-label={activitiesSelected ? 'Search activities' : 'Search users'} placeholder={activitiesSelected ? 'Search activities' : 'Search name, mobile or role'} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setSearchOpen(false); setQuery('') } }} />}
      </div>

  return <section className="manage-users" aria-labelledby="manage-users-title">
    <header className="manage-users-header"><div className="manage-users-heading"><h1 id="manage-users-title">Manage Users</h1><span>Preview</span></div><div className="manage-users-role-help"><button type="button" aria-label="User Role Permissions" aria-haspopup="dialog" aria-describedby="user-role-permissions-tooltip" onClick={() => setRolesOpen(true)}><CircleHelp size={17} /></button><span id="user-role-permissions-tooltip" role="tooltip">User Role Permissions</span></div></header>
    <div className="manage-users-body">
      <div className="manage-users-stats"><button type="button" aria-pressed={!activitiesSelected} onClick={() => selectView(false)} className={`manage-users-stat ${!activitiesSelected ? 'manage-users-stat-selected' : ''}`}><span className="manage-users-stat-label"><Users size={16} />Number of Users</span><strong>{users.length}</strong></button><button type="button" aria-pressed={activitiesSelected} onClick={() => selectView(true)} className={`manage-users-stat ${activitiesSelected ? 'manage-users-stat-selected' : ''}`}><span className="manage-users-stat-label"><Activity size={16} />Activities Performed</span><span className="manage-users-stat-bottom"><strong>{SAMPLE_ACTIVITY_COUNT}</strong><span>Last 30 Days</span></span></button></div>
      {!activitiesSelected && <div className="manage-users-toolbar">{searchControl}<div className="manage-users-actions"><button type="button" onClick={() => setAddUserOpen(true)}>Add Your CA</button><button className="manage-users-add" type="button" onClick={() => setAddUserOpen(true)}>Add New User</button></div></div>}
      {activitiesSelected ? <UserActivities query={query} users={users} searchControl={searchControl} /> : <div className="manage-users-table-wrap"><table className="manage-users-table"><caption className="sr-only">Sample business users</caption><thead><tr><th scope="col" aria-sort={sortEnabled ? ascending ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => { setSortEnabled(true); setAscending((current) => sortEnabled ? !current : true) }}>User Name<ArrowDownUp size={14} /></button></th><th scope="col">Mobile Number</th><th scope="col">Role Type</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{visible.map((user) => <tr key={user.id}><td>{user.name}</td><td>{user.phone}</td><td>{user.roleLabel}</td><td>{user.status && <span className="manage-users-joined">{user.status}</span>}</td><td>{!user.admin && <ActionMenu label={`Actions for ${user.name}`} actions={[{ label: 'Edit User', onClick: () => setEditingUser(user) }, { label: 'Delete User', onClick: () => setDeletingUser(user), danger: true }]} />}</td></tr>)}</tbody></table>{!visible.length && <p className="manage-users-empty" role="status">No users found. Try a different search.</p>}</div>}
    </div>
    {rolesOpen && <UserRolesDialog onClose={() => setRolesOpen(false)} />}
    {editingUser && <AddUserDialog businessName={businessPreview.saved?.draft.name ?? currentUser?.name ?? 'My Business'} editingUser={editingUser} onClose={() => setEditingUser(null)} onSave={(updated) => {
      setAddedUsers((current) => current.map((user) => user.id === editingUser.id ? { ...user, roleLabel: updated.roleLabel } : user))
      setEditingUser(null)
      toast.success('User role updated in preview.')
    }} />}
    {deletingUser && <ConfirmationDialog title="Are you sure you want to delete this role?" description="Once deleted, user will not be able to access your business" icon={<Trash2 size={56} strokeWidth={1.8} />} confirmLabel="Yes, Delete" onClose={() => setDeletingUser(null)} onConfirm={() => {
      setAddedUsers((current) => current.filter((user) => user.id !== deletingUser.id))
      setDeletingUser(null)
      toast.success('User removed from preview. Business access is unchanged.')
    }} />}
    {addUserOpen && <AddUserDialog businessName={businessPreview.saved?.draft.name ?? currentUser?.name ?? 'My Business'} onClose={() => setAddUserOpen(false)} onSave={(user) => {
      nextPreviewUser.current += 1
      setAddedUsers((current) => [...current, { ...user, id: `preview-user-${nextPreviewUser.current}`, status: 'Preview', admin: false }])
      setAddUserOpen(false)
      setQuery('')
      toast.success('User added to preview. No invitation has been sent.')
    }} />}
  </section>
}
