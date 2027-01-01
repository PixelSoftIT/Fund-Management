import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { DhammaWheel } from '../components/DhammaWheel'
import { SafeImg } from '../components/SafeImg'
import { DevelopedByBadge } from '../components/DevelopedByBadge'
import { SITE } from '../siteConfig'

interface EventItem { id: number; title: string; startUtc: string; location: string }

const Icon = ({ d }: { d: string }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)

const TILES = [
  { to: '/donate', title: 'Donate', text: 'Give to a fund, by card or bank transfer', icon: 'M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.5 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21z' },
  { to: '/programs#sunday-school', title: 'Sunday School', text: 'Dhamma and Sinhala classes, enrol online', icon: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16zM4 18.5A2.5 2.5 0 0 1 6.5 16H20' },
  { to: '/events', title: 'Events', text: 'Poya days, festivals and registration', icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' },
  { to: '/login', title: 'Members', text: 'Receipts, enrolments and duty roster', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
]

export function Home() {
  const { settings } = useOrgSettings()
  const [events, setEvents] = useState<EventItem[]>([])
  useEffect(() => { api.get<EventItem[]>('/api/events').then((r) => setEvents(r.data.slice(0, 3))).catch(() => setEvents([])) }, [])

  const heading = settings.shortName || settings.name
  const phone = settings.contactPhone || SITE.phoneDisplay
  const address = settings.address || SITE.address

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-accent text-brand-dark">
        <div className="absolute inset-0 bg-gradient-to-br from-accent via-accent-light to-white" />
        <DhammaWheel className="pointer-events-none absolute -left-24 -bottom-32 h-[26rem] w-[26rem] text-white opacity-50" />
        <div className="relative max-w-6xl mx-auto safe-x pt-14 pb-24 md:pt-20 md:pb-32 grid lg:grid-cols-5 gap-10 items-center">
          <div className="lg:col-span-3">
            <p className="tracking-[0.18em] text-[11px] md:text-xs uppercase font-semibold text-brand/70">{SITE.region} · Sri Lankan Buddhist temple</p>
            <h1 className="mt-3 text-4xl sm:text-5xl md:text-6xl font-semibold leading-[1.05]">{heading}</h1>
            <p className="mt-5 text-base md:text-xl text-brand-dark/80 max-w-xl leading-relaxed">
              {settings.tagline || 'A welcoming place for Dhamma, learning and community.'}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/donate" className="focus-ring bg-brand text-white px-6 py-3 rounded-full font-semibold hover:bg-brand-light transition-colors shadow-sm">Support the temple</Link>
              <Link to="/register" className="focus-ring bg-white text-brand px-6 py-3 rounded-full font-semibold hover:bg-sand transition-colors shadow-sm">Become a member</Link>
            </div>
          </div>
          <div className="lg:col-span-2">
            <SafeImg src={SITE.photos[0].url} alt={SITE.photos[0].alt} className="w-full h-64 sm:h-80 lg:h-96 object-cover"
              wrapClass="rounded-[2rem] overflow-hidden ring-4 ring-white/70 shadow-2xl bg-white/40"
              fallback={<div className="hidden lg:flex h-96 items-center justify-center rounded-[2rem] bg-white/50 ring-4 ring-white/70"><DhammaWheel className="h-40 w-40 text-accent-dark opacity-60" /></div>} />
          </div>
        </div>
      </section>

      {/* Quick actions overlapping the hero */}
      <section className="relative -mt-12 md:-mt-16 max-w-6xl mx-auto safe-x">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          {TILES.map((t) => (
            <Link key={t.title} to={t.to} className="focus-ring group bg-white rounded-2xl p-4 md:p-6 shadow-lg shadow-brand/10 border border-brand/5 hover:-translate-y-0.5 hover:shadow-xl transition">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-sand text-brand group-hover:bg-accent group-hover:text-brand-dark transition-colors"><Icon d={t.icon} /></span>
              <div className="mt-3 font-display text-lg text-brand">{t.title}</div>
              <div className="mt-1 text-sm text-ink/60 leading-snug">{t.text}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* This week at the temple */}
      <section className="max-w-6xl mx-auto safe-x py-16 grid lg:grid-cols-2 gap-8">
        <div className="min-w-0">
          <h2 className="text-3xl text-brand">At the temple</h2>
          <p className="mt-3 text-ink/70 leading-relaxed max-w-md">Regular times for families and visitors. Everyone is welcome.</p>
          <dl className="mt-6 divide-y divide-brand/10 bg-white rounded-2xl border border-brand/10">
            {[
              ['Sundays, 1:30 pm', 'Dhamma School'],
              ['Sundays, 3:30 pm', 'Sinhala Language School'],
              ['Every day, 7:30 pm', 'Evening pooja'],
              ['Fridays, 8:15 pm', 'Guided meditation'],
            ].map(([when, what]) => (
              <div key={when} className="flex items-center justify-between gap-4 px-5 py-4">
                <dt className="font-semibold text-accent-dark">{when}</dt>
                <dd className="text-ink/80 text-right">{what}</dd>
              </div>
            ))}
          </dl>
          <Link to="/programs" className="focus-ring mt-4 inline-block text-sm font-medium text-brand hover:text-accent-dark">All programs and Sunday School →</Link>
        </div>

        <div className="min-w-0">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-3xl text-brand">Upcoming events</h2>
            <Link to="/events" className="focus-ring text-sm font-medium text-brand hover:text-accent-dark">All events →</Link>
          </div>
          {events.length === 0 ? (
            <p className="mt-5 text-ink/60">No events are listed right now. Please check back soon.</p>
          ) : (
            <div className="mt-5 space-y-3">
              {events.map((ev) => {
                const d = new Date(ev.startUtc)
                return (
                  <Link key={ev.id} to="/events" className="focus-ring flex gap-4 min-w-0 bg-white rounded-2xl p-4 border border-brand/10 hover:border-accent transition-colors">
                    <div className="shrink-0 w-14 rounded-xl bg-brand text-white text-center py-2">
                      <div className="text-[11px] uppercase tracking-wide text-accent-light">{d.toLocaleDateString(undefined, { month: 'short' })}</div>
                      <div className="font-display text-2xl leading-none">{d.getDate()}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-lg text-brand">{ev.title}</div>
                      <div className="text-sm text-ink/60 truncate">{d.toLocaleDateString(undefined, { weekday: 'long' })} · {ev.location}</div>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Give and join */}
      <section className="max-w-6xl mx-auto safe-x pb-16 grid md:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-brand text-white p-7 md:p-9">
          <h2 className="text-2xl md:text-3xl">Give with generosity</h2>
          <p className="mt-3 text-white/80 leading-relaxed">Members and guests are both welcome to donate. You do not need an account, and a receipt is emailed to you.</p>
          <Link to="/donate" className="focus-ring mt-5 inline-block bg-accent text-brand-dark px-6 py-3 rounded-full font-semibold hover:bg-accent-light transition-colors">Donate now</Link>
        </div>
        <div className="rounded-3xl bg-sand p-7 md:p-9">
          <h2 className="text-2xl md:text-3xl text-brand">Become a member</h2>
          <p className="mt-3 text-ink/70 leading-relaxed">Create an account to see your giving history and receipts, enrol children in Sunday School and register for events.</p>
          <Link to="/register" className="focus-ring mt-5 inline-block bg-brand text-white px-6 py-3 rounded-full font-semibold hover:bg-brand-light transition-colors">Create an account</Link>
        </div>
      </section>

      {/* Visit */}
      <section className="bg-white border-t border-brand/10">
        <div className="max-w-6xl mx-auto safe-x py-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wide text-ink/50">Visit us</div>
            <div className="mt-1 text-lg text-brand font-display">{address}</div>
            <div className="text-sm text-ink/60 mt-1">Open to the public until 10:00 pm · <a className="underline underline-offset-2 hover:text-brand" href={`tel:${(settings.contactPhone || SITE.phoneLink).replace(/[^+\d]/g, '')}`}>{phone}</a></div>
          </div>
          <Link to="/about#contact" className="focus-ring self-start md:self-auto border border-brand/25 text-brand px-5 py-2.5 rounded-full font-medium hover:bg-brand hover:text-white transition-colors">Map and contact details</Link>
        </div>
      </section>

      {/* Website credit */}
      <section className="bg-sand border-t border-brand/10">
        <div className="max-w-6xl mx-auto safe-x py-4 flex justify-center text-ink/70 [&_a]:text-brand [&_a:hover]:text-brand-light">
          <DevelopedByBadge />
        </div>
      </section>
    </div>
  )
}
