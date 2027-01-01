import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../api/client'
import { useAuth } from '../../context/AuthContext'

interface Term { id: number; name: string; startDate: string; endDate: string; isActive: boolean }
interface Family { id: number; guardian1Name: string; childNames: string; status: string }
interface RosterRow {
  id: number; sessionDate: string; enrolmentId: number | null; status: string; notes: string | null
  familyName: string | null; phone: string | null; email: string | null; children: string; reminderSentAtUtc: string | null
}

const STATUSES = ['Scheduled', 'Confirmed', 'Done', 'Needs cover']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const input = 'focus-ring w-full px-3 py-2 rounded-lg border border-ink/15'
const smallLabel = 'block text-xs text-ink/50 mb-1'
const niceDate = (d: string) => new Date(d.slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export function RosterTab() {
  const { isAdmin, isProgramCoordinator } = useAuth()
  const canEdit = isAdmin || isProgramCoordinator
  const [terms, setTerms] = useState<Term[]>([])
  const [termId, setTermId] = useState('')
  const [rows, setRows] = useState<RosterRow[]>([])
  const [families, setFamilies] = useState<Family[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [swapFrom, setSwapFrom] = useState<number | null>(null)
  const [weekday, setWeekday] = useState('0')
  const [perWeek, setPerWeek] = useState('1')
  const [skip, setSkip] = useState('')
  const [channel, setChannel] = useState('Email')
  const [showPast, setShowPast] = useState(false)

  useEffect(() => {
    api.get('/api/program-terms').then(({ data }) => {
      setTerms(data)
      const t = data.find((x: Term) => x.isActive) ?? data[0]
      if (t) { setTermId(String(t.id)); setWeekday(String(new Date(String(t.startDate).slice(0, 10) + 'T00:00:00Z').getUTCDay())) }
    })
  }, [])

  const load = useCallback(async () => {
    if (!termId) return
    const [r, f] = await Promise.all([
      api.get('/api/refreshments', { params: { programTermId: termId } }),
      api.get('/api/enrolments', { params: { programTermId: termId } }),
    ])
    setRows(r.data); setFamilies(f.data.filter((x: Family) => x.status !== 'Withdrawn'))
  }, [termId])
  useEffect(() => { void load() }, [load])

  async function run(fn: () => Promise<string | void>) {
    setMsg(null)
    try { const m = await fn(); if (m) setMsg(m); await load() }
    catch (e: unknown) { setMsg((e as { response?: { data?: string } }).response?.data || 'That did not work. Please try again.') }
  }

  const generate = () => run(async () => {
    const { data } = await api.post('/api/refreshments/generate', {
      programTermId: Number(termId), weekday: Number(weekday), familiesPerWeek: Number(perWeek),
      skipDates: skip.split(/[\s,]+/).filter(Boolean),
    })
    return data.added ? `Added ${data.added} refreshment duties.` : 'Every week already has its families. Nothing to add.'
  })

  const clickSwap = (id: number) => {
    if (swapFrom === null) { setSwapFrom(id); return }
    if (swapFrom === id) { setSwapFrom(null); return }
    const a = swapFrom; setSwapFrom(null)
    void run(async () => { await api.post(`/api/refreshments/${a}/swap`, { withId: id }); return 'Swapped.' })
  }

  const todayStr = new Date().toLocaleDateString('en-CA')
  const shown = useMemo(() => rows.filter((r) => showPast || r.sessionDate.slice(0, 10) >= todayStr), [rows, showPast, todayStr])
  const term = terms.find((t) => String(t.id) === termId)

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-5 shadow-soft space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={smallLabel}>Program year</label>
            <select value={termId} onChange={(e) => setTermId(e.target.value)} className={input}>
              {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          {canEdit && (
            <>
              <div>
                <label className={smallLabel}>Class day</label>
                <select value={weekday} onChange={(e) => setWeekday(e.target.value)} className={input}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className={smallLabel}>Families each week</label>
                <select value={perWeek} onChange={(e) => setPerWeek(e.target.value)} className={input}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select>
              </div>
              <div className="flex-1 min-w-[12rem]">
                <label className={smallLabel}>Skip these dates (holidays), yyyy-mm-dd, comma separated</label>
                <input value={skip} onChange={(e) => setSkip(e.target.value)} placeholder="2027-04-04, 2027-09-26" className={input} />
              </div>
              <button onClick={generate} className="focus-ring px-5 py-2 rounded-full bg-brand text-white font-medium">Generate roster</button>
            </>
          )}
        </div>
        <p className="text-xs text-ink/50">
          {term ? `${term.name} runs ${term.startDate.slice(0, 10)} to ${term.endDate.slice(0, 10)}. ` : ''}
          Generating gives each enrolled family a turn in rotation, picking whoever has had the fewest turns and never the same family two weeks running. Running it again only fills gaps, so your manual changes are kept.
        </p>
        {msg && <p className="text-sm text-brand" role="status">{msg}</p>}
      </div>

      <div className="bg-white rounded-2xl p-5 shadow-soft">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h3 className="font-serif text-xl mr-auto">Refreshment roster</h3>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Show past weeks</label>
          {canEdit && (
            <>
              <select value={channel} onChange={(e) => setChannel(e.target.value)} className="focus-ring px-3 py-2 rounded-lg border border-ink/15 text-sm" aria-label="Reminder channel">
                <option value="Email">by email</option><option value="Sms">by text</option><option value="Both">email + text</option>
              </select>
              <button onClick={() => run(async () => {
                const { data } = await api.post('/api/refreshments/remind-upcoming', { programTermId: Number(termId), days: 7, channel })
                return `Reminders sent to ${data.sent} ${data.sent === 1 ? 'family' : 'families'} with duty in the next 7 days.${data.skipped.length ? ` Skipped: ${data.skipped.join('; ')}` : ''}`
              })} className="focus-ring px-4 py-2 rounded-full border border-ink/20 text-sm">Remind next 7 days</button>
            </>
          )}
        </div>
        {swapFrom !== null && <p className="text-sm text-brand mb-2">Now click Swap on the other week to exchange the two families (or click the same one to cancel).</p>}
        <div className="divide-y divide-ink/10">
          {shown.map((r) => (
            <div key={r.id} className={`py-3 grid md:grid-cols-[11rem_1fr_9rem_1fr_auto] gap-3 items-center ${swapFrom === r.id ? 'bg-amber-50' : ''}`}>
              <div className="font-medium">{niceDate(r.sessionDate)}</div>
              <div>
                {canEdit ? (
                  <select value={r.enrolmentId ?? ''} aria-label={`Family for ${niceDate(r.sessionDate)}`}
                    onChange={(e) => run(async () => { await api.put(`/api/refreshments/${r.id}`, { enrolmentId: e.target.value ? Number(e.target.value) : null }) })} className={input}>
                    <option value="">Not assigned</option>
                    {families.map((f) => <option key={f.id} value={f.id}>{f.guardian1Name} ({f.childNames})</option>)}
                  </select>
                ) : <span>{r.familyName ?? 'Not assigned'}</span>}
                <div className="text-xs text-ink/50 mt-0.5">{[r.phone, r.email].filter(Boolean).join(' · ')}{r.reminderSentAtUtc ? ` · reminded ${new Date(r.reminderSentAtUtc).toLocaleDateString()}` : ''}</div>
              </div>
              <select value={r.status} disabled={!canEdit} aria-label="Status"
                onChange={(e) => run(async () => { await api.put(`/api/refreshments/${r.id}`, { status: e.target.value }) })} className={input}>
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
              <input defaultValue={r.notes ?? ''} disabled={!canEdit} placeholder="Notes (e.g. bring fruit)" aria-label="Notes"
                onBlur={(e) => { if ((r.notes ?? '') !== e.target.value) void run(async () => { await api.put(`/api/refreshments/${r.id}`, { notes: e.target.value }) }) }} className={input} />
              {canEdit && (
                <div className="flex gap-2 text-sm">
                  <button onClick={() => clickSwap(r.id)} className="focus-ring px-3 py-1 rounded-full border border-ink/20">Swap</button>
                  <button onClick={() => run(async () => { await api.post(`/api/refreshments/${r.id}/remind`, { channel }); return 'Reminder sent.' })} className="focus-ring px-3 py-1 rounded-full border border-ink/20">Remind</button>
                  <button onClick={() => run(async () => { await api.delete(`/api/refreshments/${r.id}`) })} className="focus-ring px-3 py-1 text-red-700">Remove</button>
                </div>
              )}
            </div>
          ))}
          {!shown.length && <p className="text-sm text-ink/50 py-4">No roster yet. Choose the class day and click Generate roster.</p>}
        </div>
      </div>
    </div>
  )
}
