import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface Meeting {
  id: number; title: string; type: string; status: string; scheduledAtUtc: string
  location: string; agendaText: string | null; minutesText: string | null
}

export function MeetingsTab() {
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [form, setForm] = useState({ title: '', type: 'Board', scheduledAt: '', location: '', agendaText: '' })
  const [msg, setMsg] = useState<string | null>(null)
  const [minutesFor, setMinutesFor] = useState<number | null>(null)
  const [minutesText, setMinutesText] = useState('')

  function load() { api.get<Meeting[]>('/api/meetings').then((res) => setMeetings(res.data)) }
  useEffect(load, [])

  async function createMeeting(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await api.post('/api/meetings', {
        title: form.title,
        type: form.type,
        scheduledAtUtc: new Date(form.scheduledAt).toISOString(),
        location: form.location,
        agendaText: form.agendaText || null,
      })
      setForm({ title: '', type: 'Board', scheduledAt: '', location: '', agendaText: '' })
      setMsg('Meeting scheduled.')
      load()
    } catch { setMsg('Could not schedule meeting.') }
  }

  async function saveMinutes(id: number) {
    await api.post(`/api/meetings/${id}/minutes`, { minutesText, attendees: [] })
    setMinutesFor(null)
    setMinutesText('')
    load()
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
        <h2 className="font-display text-xl font-semibold mb-4">Schedule a meeting</h2>
        <form onSubmit={createMeeting} className="space-y-3">
          <input required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
            <option>Board</option><option>Committee</option><option>General</option><option>Volunteer</option><option>Other</option>
          </select>
          <input required type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <input required placeholder="Location or video call link" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <textarea placeholder="Agenda (optional)" value={form.agendaText} onChange={(e) => setForm({ ...form, agendaText: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          {msg && <p className="text-sm text-teal">{msg}</p>}
          <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Schedule meeting</button>
        </form>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-4">Meetings</h2>
        <div className="space-y-3">
          {meetings.map((m) => (
            <div key={m.id} className="bg-white rounded-2xl shadow-sm p-4">
              <div className="flex justify-between">
                <div>
                  <div className="font-medium">{m.title}</div>
                  <div className="text-xs text-ink/50">{m.type} · {new Date(m.scheduledAtUtc).toLocaleString()} · {m.location}</div>
                </div>
                <span className={`text-xs px-2 py-1 rounded-full h-fit ${m.status === 'Completed' ? 'bg-teal/20 text-teal' : m.status === 'Cancelled' ? 'bg-ink/10 text-ink/50' : 'bg-accent/20 text-accent-dark'}`}>{m.status}</span>
              </div>
              {m.agendaText && <p className="text-sm text-ink/70 mt-2">{m.agendaText}</p>}

              {m.minutesText ? (
                <div className="mt-2 text-sm bg-ivory rounded-lg p-3">
                  <div className="text-xs text-ink/50 mb-1">Minutes</div>
                  {m.minutesText}
                </div>
              ) : m.status === 'Scheduled' && (
                minutesFor === m.id ? (
                  <div className="mt-2 space-y-2">
                    <textarea placeholder="Meeting minutes…" value={minutesText} onChange={(e) => setMinutesText(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15 text-sm" />
                    <button onClick={() => saveMinutes(m.id)} className="focus-ring text-sm bg-brand text-ivory px-3 py-1.5 rounded-lg font-medium">Save minutes</button>
                  </div>
                ) : (
                  <button onClick={() => setMinutesFor(m.id)} className="focus-ring text-sm text-brand font-medium mt-2">Record minutes</button>
                )
              )}
            </div>
          ))}
          {meetings.length === 0 && <p className="text-ink/50 text-sm">No meetings scheduled yet.</p>}
        </div>
      </div>
    </div>
  )
}
