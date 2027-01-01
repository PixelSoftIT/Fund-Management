import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import { api } from '../../api/client'
import { useOrgSettings } from '../../context/OrgSettingsContext'

interface Term { id: number; name: string; isActive: boolean }
interface Student {
  studentCode: string; name: string; className: string; yearLevel: string; family: string
  medicalAlert: string | null; medicalPlanNotes: string | null; medication: string | null; photoConsent: boolean
  present?: boolean; scannedAtUtc?: string | null; scannedOutAtUtc?: string | null; method?: string | null
}
interface SessionData { total: number; presentCount: number; classes?: string[]; children: Student[] }
interface ScanResult { result: string; message?: string; student?: Student; presentCount?: number; scannedAtUtc?: string; scannedOutAtUtc?: string }

const hm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')
const today = () => new Date().toLocaleDateString('en-CA') // yyyy-mm-dd on this device
const input = 'focus-ring w-full px-3 py-2 rounded-lg border border-ink/15'

function beep(ok: boolean) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain()
    o.frequency.value = ok ? 880 : 220; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination)
    o.start(); o.stop(ctx.currentTime + (ok ? 0.12 : 0.35))
    setTimeout(() => ctx.close(), 600)
  } catch { /* sound is optional */ }
  try { navigator.vibrate?.(ok ? 80 : [120, 60, 120]) } catch { /* optional */ }
}

export function AttendanceTab() {
  const { settings } = useOrgSettings()
  const [terms, setTerms] = useState<Term[]>([])
  const [termId, setTermId] = useState('')
  const [date, setDate] = useState(today())
  const [session, setSession] = useState<SessionData | null>(null)
  const [last, setLast] = useState<ScanResult | null>(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraMsg, setCameraMsg] = useState<string | null>(null)
  const [className, setClassName] = useState('')
  const classRef = useRef(className); classRef.current = className
  const [kiosk, setKiosk] = useState(false)
  const [reportClass, setReportClass] = useState('')
  const [reportFrom, setReportFrom] = useState('')
  const [reportTo, setReportTo] = useState('')
  const [reportMsg, setReportMsg] = useState<string | null>(null)
  const [mode, setMode] = useState<'in' | 'out'>('in')
  const modeRef = useRef<'in' | 'out'>('in'); modeRef.current = mode
  const [typed, setTyped] = useState('')
  const [filter, setFilter] = useState('')
  const [onlyAbsent, setOnlyAbsent] = useState(false)
  const scanner = useRef<Html5Qrcode | null>(null)
  const lastRead = useRef({ code: '', at: 0 })
  const termRef = useRef(termId); termRef.current = termId
  const dateRef = useRef(date); dateRef.current = date

  useEffect(() => {
    api.get('/api/program-terms').then(({ data }) => {
      setTerms(data)
      const t = data.find((x: Term) => x.isActive) ?? data[0]
      if (t) setTermId(String(t.id))
    })
  }, [])

  const load = useCallback(async () => {
    if (!termRef.current) return
    const { data } = await api.get('/api/attendance/session', { params: { programTermId: termRef.current, date: dateRef.current, className: classRef.current || undefined } })
    setSession(data)
  }, [])
  useEffect(() => { void load() }, [termId, date, className, load])
  useEffect(() => { setClassName(''); setReportClass('') }, [termId])
  // Kiosk: the result clears itself so the next parent sees a fresh screen.
  useEffect(() => {
    if (!kiosk || !last) return
    const t = setTimeout(() => setLast(null), 5000)
    return () => clearTimeout(t)
  }, [kiosk, last])
  useEffect(() => { if (kiosk && !cameraOn) void startCamera() }, [kiosk]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = useCallback(async (raw: string) => {
    const code = raw.trim()
    if (!code) return
    try {
      const { data } = await api.post('/api/attendance/scan', { code, sessionDate: dateRef.current, mode: modeRef.current })
      setLast(data); beep(data.result === 'Recorded' || data.result === 'PickedUp')
    } catch (e: unknown) {
      const d = (e as { response?: { data?: ScanResult } }).response?.data
      setLast(d && d.result ? d : { result: 'Error', message: 'Could not record that scan. Check your connection and try again.' }); beep(false)
    }
    void load()
  }, [load])

  const onDecoded = useCallback((text: string) => {
    const now = Date.now()
    if (text === lastRead.current.code && now - lastRead.current.at < 3500) return // same card held in view
    lastRead.current = { code: text, at: now }
    void submit(text)
  }, [submit])

  async function startCamera() {
    setCameraMsg(null)
    try {
      const s = new Html5Qrcode('scanner-region', { formatsToSupport: [Html5QrcodeSupportedFormats.CODE_128], verbose: false })
      scanner.current = s
      await s.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 300, height: 110 } }, onDecoded, () => undefined)
      setCameraOn(true)
    } catch {
      setCameraMsg('The camera could not start. Allow camera access for this site in your browser, or use a handheld scanner or the list below.')
      scanner.current = null
    }
  }
  async function stopCamera() {
    try { await scanner.current?.stop(); scanner.current?.clear() } catch { /* already stopped */ }
    scanner.current = null; setCameraOn(false)
  }
  useEffect(() => () => { void scanner.current?.stop().catch(() => undefined) }, [])

  async function toggle(code: string, present: boolean) {
    await api.post('/api/attendance/manual', { studentCode: code, sessionDate: date, present })
    await load()
  }

  async function setOut(code: string, out: boolean) {
    await api.post('/api/attendance/manual-out', { studentCode: code, sessionDate: date, out })
    await load()
  }

  const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)
  function reportUrl(format: 'csv' | 'pdf' | 'tsv') {
    const p = new URLSearchParams({ programTermId: termId, format, tz: Intl.DateTimeFormat().resolvedOptions().timeZone })
    if (reportClass) p.set('className', reportClass)
    if (reportFrom) p.set('from', reportFrom)
    if (reportTo) p.set('to', reportTo)
    return `/api/attendance/class-report?${p.toString()}`
  }
  async function copyForSheets() {
    setReportMsg(null)
    try {
      const res = await api.get(reportUrl('tsv'), { responseType: 'text', transformResponse: (d) => d })
      await navigator.clipboard.writeText(res.data as string)
      setReportMsg('Copied. Open a Google Sheet, click cell A1 and paste (Ctrl+V or Cmd+V).')
    } catch { setReportMsg('Could not copy. Download the CSV and use File > Import in Google Sheets instead.') }
  }

  async function download(url: string, name: string) {
    const res = await api.get(url, { responseType: 'blob' })
    const href = URL.createObjectURL(res.data)
    const a = document.createElement('a'); a.href = href; a.download = name; a.click(); URL.revokeObjectURL(href)
  }

  const rows = useMemo(() => (session?.children ?? []).filter((c) => {
    if (onlyAbsent && c.present) return false
    const q = filter.trim().toLowerCase()
    return !q || c.name.toLowerCase().includes(q) || c.studentCode.toLowerCase().includes(q) || c.className.toLowerCase().includes(q)
  }), [session, filter, onlyAbsent])

  const tone = last?.result === 'Recorded' || last?.result === 'PickedUp' ? 'bg-sky-50 border-sky-400 text-sky-900'
    : (last?.result === 'AlreadyScanned' || last?.result === 'AlreadyOut') ? 'bg-amber-50 border-amber-400 text-amber-900' : 'bg-red-50 border-red-400 text-red-900'

  const firstName = (n?: string) => (n ?? '').split(' ')[0]
  return (
    <div className={kiosk ? 'fixed inset-0 z-50 overflow-auto bg-ivory p-6 space-y-6' : 'space-y-6'} data-testid={kiosk ? 'kiosk' : undefined}>
      {kiosk && (
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold">{mode === 'in' ? 'Welcome! Scan your child\u2019s card' : 'Pick-up: scan your child\u2019s card'}</h2>
            <p className="text-ink/60">Hold the barcode card in front of the camera.</p>
          </div>
          <button onClick={async () => { await stopCamera(); setKiosk(false); setLast(null) }} className="focus-ring text-xs px-3 py-1 rounded-full border border-ink/20 text-ink/50">Staff: exit kiosk</button>
        </div>
      )}
      <div className="bg-white rounded-2xl p-5 shadow-soft space-y-4">
        <div className={`flex flex-wrap items-end gap-3 ${kiosk ? 'hidden' : ''}`}>
          <div>
            <label className="block text-xs text-ink/50 mb-1">{settings.programsLabel} year</label>
            <select value={termId} onChange={(e) => setTermId(e.target.value)} className={input}>
              {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">Class date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
          </div>
          <div className="ml-auto text-right">
            <div className="text-xs text-ink/50">Present</div>
            <div className="font-serif text-3xl text-brand" data-testid="present-count">{session?.presentCount ?? 0}<span className="text-lg text-ink/40"> / {session?.total ?? 0}</span></div>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          <div className="space-y-3">
            <div className={`inline-flex rounded-full border border-ink/20 overflow-hidden ${kiosk ? 'hidden' : ''}`} role="group" aria-label="Scan mode">
              <button type="button" onClick={() => setMode('in')} aria-pressed={mode === 'in'} className={`focus-ring px-4 py-2 text-sm font-medium ${mode === 'in' ? 'bg-brand text-white' : ''}`}>Arrival (check in)</button>
              <button type="button" onClick={() => setMode('out')} aria-pressed={mode === 'out'} className={`focus-ring px-4 py-2 text-sm font-medium ${mode === 'out' ? 'bg-brand text-white' : ''}`}>Pick-up (check out)</button>
            </div>
            <div id="scanner-region" className={`rounded-xl overflow-hidden bg-ink/5 ${cameraOn ? '' : 'hidden'}`} />
            <div className={`flex flex-wrap gap-2 ${kiosk ? 'hidden' : ''}`}>
              {!cameraOn
                ? <button onClick={startCamera} className="focus-ring px-4 py-2 rounded-full bg-brand text-white font-medium">Start camera scanner</button>
                : <button onClick={stopCamera} className="focus-ring px-4 py-2 rounded-full border border-ink/20 font-medium">Stop camera</button>}
              <button onClick={() => setKiosk(true)} className="focus-ring px-4 py-2 rounded-full border border-ink/20 text-sm">Kiosk mode (parents scan)</button>
              <button onClick={() => download(`/api/attendance/cards.pdf?programTermId=${termId}`, 'student-barcode-cards.pdf')} className="focus-ring px-4 py-2 rounded-full border border-ink/20 text-sm">Print barcode cards</button>
              <button onClick={() => download(`/api/attendance/report.csv?programTermId=${termId}&tz=${tz}`, 'attendance.csv')} className="focus-ring px-4 py-2 rounded-full border border-ink/20 text-sm">Download attendance CSV</button>
            </div>
            {cameraMsg && <p className="text-sm text-red-700">{cameraMsg}</p>}
            <p className={`text-xs text-ink/50 ${kiosk ? 'hidden' : ''}`}>Hold a student's card in front of the camera. Works on a phone, tablet, iPad or computer. The camera needs a secure (https) page.</p>
            <form onSubmit={(e) => { e.preventDefault(); void submit(typed); setTyped('') }} className="flex gap-2">
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Handheld scanner: click here, then scan (or type a code)" className={input} aria-label="Scan or type a student code" />
              <button className="focus-ring px-4 py-2 rounded-lg border border-ink/20">Add</button>
            </form>
          </div>

          <div aria-live="polite">
            {kiosk && last ? (
              <div className={`rounded-2xl border-4 p-8 text-center ${tone}`} data-testid="kiosk-result">
                {last.student ? (
                  <>
                    <div className="font-display text-5xl">
                      {last.result === 'Recorded' ? `Welcome, ${firstName(last.student.name)}!` : last.result === 'PickedUp' ? `Goodbye, ${firstName(last.student.name)}!`
                        : last.result === 'AlreadyScanned' ? `${firstName(last.student.name)} is already here` : last.result === 'AlreadyOut' ? `${firstName(last.student.name)} has already been picked up`
                        : `${firstName(last.student.name)}: please see the office`}
                    </div>
                    {last.student.medicalAlert && <div className="mt-4 text-lg">Please let the teacher know about your child&rsquo;s medical alert.</div>}
                  </>
                ) : <div className="text-2xl">{last.result === 'Unknown' ? 'We could not read that card. Please see the office.' : last.message}</div>}
              </div>
            ) : last ? (
              <div className={`rounded-xl border-2 p-4 ${tone}`} data-testid="scan-result">
                <div className="text-xs uppercase tracking-wide font-semibold">
                  {last.result === 'Recorded' ? 'Present' : last.result === 'PickedUp' ? 'Picked up' : last.result === 'AlreadyOut' ? 'Already picked up' : last.result === 'NotCheckedIn' ? 'Not checked in today' : last.result === 'AlreadyScanned' ? 'Already scanned today' : last.result === 'Withdrawn' ? 'Withdrawn' : last.result === 'Unknown' ? 'Unknown code' : 'Problem'}
                </div>
                {last.student ? (
                  <>
                    <div className="font-serif text-2xl mt-1">{last.student.name}</div>
                    {last.scannedOutAtUtc && <div className="text-sm font-medium">In {hm(last.scannedAtUtc)} · Out {hm(last.scannedOutAtUtc)}</div>}
                    <div className="text-sm">{[last.student.className, last.student.yearLevel].filter(Boolean).join(' · ')} · Family {last.student.family}</div>
                    {last.student.medicalAlert && (
                      <div className="mt-2 rounded-lg bg-red-600 text-white px-3 py-2 text-sm font-semibold">
                        Medical: {last.student.medicalAlert}{last.student.medicalPlanNotes ? ` (${last.student.medicalPlanNotes})` : ''}
                      </div>
                    )}
                    {last.student.medication && <div className="mt-2 rounded-lg bg-amber-200 text-amber-950 px-3 py-2 text-sm">Medication: {last.student.medication}</div>}
                    {!last.student.photoConsent && <div className="mt-2 text-xs">No photo consent on file.</div>}
                  </>
                ) : <div className="mt-1">{last.message}</div>}
              </div>
            ) : (
              <div className="rounded-xl border-2 border-dashed border-ink/15 p-6 text-sm text-ink/50">{kiosk ? 'Waiting for a card...' : "Scan a card and the student's name, class and any medical alert appear here."}</div>
            )}
          </div>
        </div>
      </div>

      <div className={`bg-white rounded-2xl p-5 shadow-soft ${kiosk ? 'hidden' : ''}`}>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h3 className="font-serif text-xl mr-auto">Class list</h3>
          <select value={className} onChange={(e) => setClassName(e.target.value)} className={`${input} max-w-[14rem]`} aria-label="Class">
            <option value="">All classes</option>
            {(session?.classes ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyAbsent} onChange={(e) => setOnlyAbsent(e.target.checked)} /> Only not yet present</label>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name, class or code" className={`${input} max-w-xs`} />
        </div>
        <div className="divide-y divide-ink/10">
          {rows.map((c) => (
            <label key={c.studentCode} className="flex items-center gap-3 py-2 cursor-pointer">
              <input type="checkbox" checked={!!c.present} onChange={(e) => toggle(c.studentCode, e.target.checked)} className="h-5 w-5" aria-label={`Present: ${c.name}`} />
              <span className="flex-1">
                <span className="font-medium">{c.name}</span>
                <span className="text-sm text-ink/50"> · {[c.className, c.yearLevel].filter(Boolean).join(' · ') || 'No class yet'} · {c.studentCode}</span>
              </span>
              {c.medicalAlert && <span className="text-xs rounded-full bg-red-100 text-red-700 px-2 py-0.5">Medical</span>}
              <button type="button" onClick={(e) => { e.preventDefault(); void download(`/api/attendance/cards.pdf?studentCode=${c.studentCode}`, `card-${c.studentCode}.pdf`) }}
                className="focus-ring text-xs px-2 py-1 rounded-full border border-ink/20 whitespace-nowrap" title="Print a replacement card with the same number">Reprint card</button>
              {c.present && (
                <span className="text-xs text-ink/60 text-right">
                  In {hm(c.scannedAtUtc)} · {c.scannedOutAtUtc ? `Out ${hm(c.scannedOutAtUtc)}` : <span className="text-amber-700">Not picked up</span>}
                </span>
              )}
              {c.present && (
                <button type="button" onClick={(e) => { e.preventDefault(); void setOut(c.studentCode, !c.scannedOutAtUtc) }}
                  className="focus-ring text-xs px-2 py-1 rounded-full border border-ink/20 whitespace-nowrap">{c.scannedOutAtUtc ? 'Undo out' : 'Mark out'}</button>
              )}
            </label>
          ))}
          {!rows.length && <p className="text-sm text-ink/50 py-4">{session?.total ? 'Nobody matches.' : 'No enrolled students for this year yet.'}</p>}
        </div>
      </div>

      <div className={`bg-white rounded-2xl p-5 shadow-soft space-y-3 ${kiosk ? 'hidden' : ''}`} data-testid="class-report">
        <h3 className="font-serif text-xl">Class attendance report</h3>
        <p className="text-sm text-ink/60">One block per class for the selected {settings.programsLabel} year, with every class day, days present and attendance %.</p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-ink/50 mb-1">Class</label>
            <select value={reportClass} onChange={(e) => setReportClass(e.target.value)} className={input} aria-label="Report class">
              <option value="">All classes</option>
              {(session?.classes ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div><label className="block text-xs text-ink/50 mb-1">From (optional)</label><input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} className={input} /></div>
          <div><label className="block text-xs text-ink/50 mb-1">To (optional)</label><input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} className={input} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => download(reportUrl('csv'), 'class-attendance.csv')} className="focus-ring px-4 py-2 rounded-full bg-brand text-white font-medium">Download CSV</button>
          <button onClick={() => download(reportUrl('pdf'), 'class-attendance.pdf')} className="focus-ring px-4 py-2 rounded-full bg-brand text-white font-medium">Download PDF</button>
          <button onClick={copyForSheets} className="focus-ring px-4 py-2 rounded-full border border-ink/20 font-medium">Copy for Google Sheets</button>
          <a href="https://sheets.new" target="_blank" rel="noreferrer" className="focus-ring px-4 py-2 rounded-full border border-ink/20 font-medium">Open a new Google Sheet</a>
        </div>
        {reportMsg && <p role="status" className="text-sm text-ink/70">{reportMsg}</p>}
        <p className="text-xs text-ink/50">Google Sheets: choose Copy for Google Sheets, open a new sheet, click A1 and paste. Or download the CSV and use File &gt; Import. A child in both the Dhamma and Sinhala schools appears under each class.</p>
      </div>
    </div>
  )
}
