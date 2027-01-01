import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface UserRow { id: string; email: string; fullName: string; isActive: boolean; roles: string[] }

const ASSIGNABLE_ROLES = ['Admin', 'Treasurer', 'Secretary', 'ProgramCoordinator', 'Member']

export function UsersTab() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  function load() { api.get<UserRow[]>('/api/admin/users').then((res) => setUsers(res.data)) }
  useEffect(load, [])

  async function toggleRole(userId: string, role: string, hasRole: boolean) {
    setMsg(null)
    try {
      if (hasRole) await api.post(`/api/admin/users/${userId}/remove-role`, { role })
      else await api.post(`/api/admin/users/${userId}/assign-role`, { role })
      load()
    } catch {
      setMsg('Could not update role.')
    }
  }

  return (
    <div>
      <h2 className="font-display text-xl font-semibold mb-1">Users &amp; roles</h2>
      <p className="text-sm text-ink/50 mb-4">
        Admin has full access. Treasurer manages invoices/expenses/income/receipts. Secretary manages meetings and notifications.
      </p>
      {msg && <p className="text-sm text-red-700 mb-2">{msg}</p>}
      <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
        {users.map((u) => (
          <div key={u.id} className="p-4 flex flex-wrap justify-between gap-3 items-center">
            <div>
              <div className="font-medium">{u.fullName}</div>
              <div className="text-sm text-ink/50">{u.email}</div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {ASSIGNABLE_ROLES.map((role) => {
                const has = u.roles.includes(role)
                return (
                  <button
                    key={role}
                    onClick={() => toggleRole(u.id, role, has)}
                    className={`focus-ring text-xs px-3 py-1.5 rounded-full border ${has ? 'bg-brand text-ivory border-brand' : 'border-ink/15 text-ink/60'}`}
                  >
                    {role}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {users.length === 0 && <p className="p-4 text-ink/50 text-sm">No users yet.</p>}
      </div>
    </div>
  )
}
