import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface Contact {
  id: number
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  notes: string | null
}

export function ContactsTab() {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', notes: '' })
  const [msg, setMsg] = useState<string | null>(null)

  function load() {
    api.get<Contact[]>('/api/contacts').then((res) => setContacts(res.data))
  }
  useEffect(load, [])

  async function createContact(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await api.post('/api/contacts', form)
      setForm({ firstName: '', lastName: '', email: '', phone: '', notes: '' })
      setMsg('Contact added.')
      load()
    } catch {
      setMsg('Could not add contact.')
    }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
        <h2 className="font-display text-xl font-semibold mb-1">Add a non-member contact</h2>
        <p className="text-sm text-ink/50 mb-4">For guest donors, prospective members, or vendors you want to invoice or message without full membership.</p>
        <form onSubmit={createContact} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <input required placeholder="First name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            <input required placeholder="Last name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
          <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <textarea placeholder="Notes (optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          {msg && <p className="text-sm text-teal">{msg}</p>}
          <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Add contact</button>
        </form>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-4">Contacts</h2>
        <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
          {contacts.map((c) => (
            <div key={c.id} className="p-4">
              <div className="font-medium">{c.firstName} {c.lastName}</div>
              <div className="text-sm text-ink/60">{c.email} {c.phone && `· ${c.phone}`}</div>
              {c.notes && <div className="text-xs text-ink/50 mt-1">{c.notes}</div>}
            </div>
          ))}
          {contacts.length === 0 && <p className="p-4 text-ink/50 text-sm">No contacts yet.</p>}
        </div>
      </div>
    </div>
  )
}
