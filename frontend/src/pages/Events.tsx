import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { PageHero } from '../components/PageHero'

interface EventItem {
  id: number
  title: string
  description: string
  startUtc: string
  location: string
  ticketPrice: number | null
  capacity: number | null
  registeredCount: number
  openToPublic: boolean
  linkedProjects: { id: number; name: string }[]
}

export function Events() {
  const [events, setEvents] = useState<EventItem[]>([])
  const [registering, setRegistering] = useState<number | null>(null)
  const [form, setForm] = useState({ name: '', email: '', phone: '', guests: 1 })
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    api.get<EventItem[]>('/api/events').then((res) => setEvents(res.data))
  }, [])

  async function submitRegistration(ev: EventItem) {
    setMessage(null)
    try {
      await api.post('/api/events/register', {
        eventId: ev.id,
        attendeeName: form.name,
        attendeeEmail: form.email,
        attendeePhone: form.phone,
        guestCount: form.guests,
      })
      setMessage(ev.ticketPrice ? 'Registered — payment link will follow shortly.' : 'You are registered! See you there.')
      setRegistering(null)
    } catch {
      setMessage('Could not complete registration. Please try again.')
    }
  }

  return (
    <div>
      <PageHero eyebrow="Events" title="Upcoming events" intro="Poya days, festivals and working bees. Register online for events that need it." />
    <div className="max-w-4xl mx-auto safe-x py-12">
      <div className="space-y-4">
        {events.map((ev) => (
          <div key={ev.id} className="bg-white rounded-2xl shadow-sm p-6">
            <div className="flex flex-wrap justify-between gap-4">
              <div>
                <h2 className="text-xl font-display font-semibold">{ev.title}</h2>
                <p className="text-sm text-ink/60">
                  {new Date(ev.startUtc).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {ev.location}
                </p>
                <p className="mt-2 text-ink/80">{ev.description}</p>
                {ev.capacity && <p className="text-xs text-ink/50 mt-1">{ev.registeredCount} of {ev.capacity} spots taken</p>}
                {ev.linkedProjects.length > 0 && (
                  <p className="text-xs text-teal mt-1">Supporting: {ev.linkedProjects.map((p) => p.name).join(', ')}</p>
                )}
              </div>
              <div className="text-right">
                <div className="font-semibold text-teal mb-2">{ev.ticketPrice ? `$${ev.ticketPrice}` : 'Free'}</div>
                <button onClick={() => setRegistering(ev.id)} className="focus-ring bg-accent text-brand-dark px-4 py-2 rounded-full font-medium hover:bg-accent-light">
                  Register
                </button>
              </div>
            </div>

            {registering === ev.id && (
              <div className="mt-4 border-t border-ink/10 pt-4 grid sm:grid-cols-2 gap-3">
                <input placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" />
                <input placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" />
                <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" />
                <input placeholder="Guests" type="number" min={1} value={form.guests} onChange={(e) => setForm({ ...form, guests: Number(e.target.value) })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" />
                <button onClick={() => submitRegistration(ev)} className="focus-ring sm:col-span-2 bg-brand text-ivory py-2 rounded-lg font-medium hover:bg-brand-light">
                  Confirm registration
                </button>
              </div>
            )}
          </div>
        ))}
        {events.length === 0 && <p className="text-ink/50">No upcoming events right now — check back soon.</p>}
      </div>
      {message && <p className="mt-6 text-teal font-medium" role="status">{message}</p>}
    </div>
    </div>
  )
}
