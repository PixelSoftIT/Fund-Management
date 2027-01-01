import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface Project { id: number; name: string }
interface Fund { id: number; name: string }
interface LinkedProject { id: number; name: string }
interface EventRow {
  id: number
  title: string
  description: string
  startUtc: string
  location: string
  ticketPrice: number | null
  capacity: number | null
  registeredCount: number
  openToPublic: boolean
  linkedProjects: LinkedProject[]
}

const emptyForm = {
  title: '', description: '', startUtc: '', endUtc: '', location: '',
  ticketPrice: '', capacity: '', openToPublic: true, linkedFundId: '', projectIds: [] as number[],
}

export function EventsTab() {
  const [events, setEvents] = useState<EventRow[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [funds, setFunds] = useState<Fund[]>([])
  const [form, setForm] = useState(emptyForm)
  const [msg, setMsg] = useState<string | null>(null)

  function loadEvents() { api.get<EventRow[]>('/api/events/all').then((res) => setEvents(res.data)) }
  useEffect(() => {
    loadEvents()
    api.get('/api/projects?activeOnly=false').then((res) => setProjects(res.data.map((p: any) => ({ id: p.id, name: p.name }))))
    api.get<Fund[]>('/api/funds').then((res) => setFunds(res.data))
  }, [])

  function toggleProject(id: number) {
    setForm((f) => ({ ...f, projectIds: f.projectIds.includes(id) ? f.projectIds.filter((p) => p !== id) : [...f.projectIds, id] }))
  }

  async function createEvent(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await api.post('/api/events', {
        title: form.title,
        description: form.description,
        startUtc: new Date(form.startUtc).toISOString(),
        endUtc: form.endUtc ? new Date(form.endUtc).toISOString() : null,
        location: form.location,
        ticketPrice: form.ticketPrice ? Number(form.ticketPrice) : null,
        capacity: form.capacity ? Number(form.capacity) : null,
        openToPublic: form.openToPublic,
        linkedFundId: form.linkedFundId ? Number(form.linkedFundId) : null,
        projectIds: form.projectIds,
      })
      setForm(emptyForm)
      setMsg('Event created.')
      loadEvents()
    } catch { setMsg('Could not create event.') }
  }

  async function deactivate(id: number) {
    await api.post(`/api/events/${id}/deactivate`)
    loadEvents()
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
        <h2 className="font-display text-xl font-semibold mb-4">Create an event</h2>
        <form onSubmit={createEvent} className="space-y-3">
          <input required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <textarea placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-ink/50 mb-1">Start</label>
              <input required type="datetime-local" value={form.startUtc} onChange={(e) => setForm({ ...form, startUtc: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>
            <div>
              <label className="block text-xs text-ink/50 mb-1">End (optional)</label>
              <input type="datetime-local" value={form.endUtc} onChange={(e) => setForm({ ...form, endUtc: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>
          </div>
          <input required placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <div className="grid sm:grid-cols-2 gap-3">
            <input type="number" step="0.01" placeholder="Ticket price (blank = free)" value={form.ticketPrice} onChange={(e) => setForm({ ...form, ticketPrice: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            <input type="number" placeholder="Capacity (optional)" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>

          <div>
            <label className="block text-xs text-ink/50 mb-1">Ticket revenue fund (optional)</label>
            <select value={form.linkedFundId} onChange={(e) => setForm({ ...form, linkedFundId: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
              <option value="">None</option>
              {funds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-ink/50 mb-1">Linked projects (this event supports — pick any number)</label>
            <div className="flex flex-wrap gap-2">
              {projects.map((p) => (
                <button type="button" key={p.id} onClick={() => toggleProject(p.id)}
                  className={`focus-ring text-xs px-3 py-1.5 rounded-full border ${form.projectIds.includes(p.id) ? 'bg-brand text-ivory border-brand' : 'border-ink/15 text-ink/60'}`}>
                  {p.name}
                </button>
              ))}
              {projects.length === 0 && <span className="text-xs text-ink/40">No projects yet.</span>}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.openToPublic} onChange={(e) => setForm({ ...form, openToPublic: e.target.checked })} />
            Open to the public (not just members)
          </label>

          {msg && <p className="text-sm text-teal">{msg}</p>}
          <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Create event</button>
        </form>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-4">Events</h2>
        <div className="space-y-3">
          {events.map((ev) => (
            <div key={ev.id} className="bg-white rounded-2xl shadow-sm p-4">
              <div className="flex justify-between">
                <div>
                  <div className="font-medium">{ev.title}</div>
                  <div className="text-xs text-ink/50">{new Date(ev.startUtc).toLocaleString()} · {ev.location}</div>
                  {ev.linkedProjects.length > 0 && (
                    <div className="text-xs text-accent-dark mt-1">Supports: {ev.linkedProjects.map((p) => p.name).join(', ')}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold">{ev.ticketPrice ? `$${ev.ticketPrice}` : 'Free'}</div>
                  <button onClick={() => deactivate(ev.id)} className="focus-ring text-xs text-red-700 mt-1">Deactivate</button>
                </div>
              </div>
            </div>
          ))}
          {events.length === 0 && <p className="text-ink/50 text-sm">No events yet.</p>}
        </div>
      </div>
    </div>
  )
}
