import { useEffect, useMemo, useState } from 'react'
import { checkEnrolment } from '../lib/enrolmentRules'
import { loadStripe } from '@stripe/stripe-js'
import { Elements } from '@stripe/react-stripe-js'
import { api, STRIPE_PUBLISHABLE_KEY } from '../api/client'
import { StripeCheckoutForm } from '../components/StripeCheckoutForm'
import { useAuth } from '../context/AuthContext'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { PageHero } from '../components/PageHero'

interface Term { id: number; name: string }
interface Kid {
  studentCode?: string | null
  givenNames: string; familyName: string; dateOfBirth: string; gender: string
  yearLevel: string; daySchoolName: string
  enrolDhammaSchool: boolean; enrolSinhalaSchool: boolean
  hasMedicalCondition: boolean; medicalCondition: string; medicalPlanNotes: string
  onMedication: boolean; medicationDetails: string
  consentEvents: boolean; consentPhotos: boolean
  dhammaSchoolClass?: string | null; sinhalaSchoolClass?: string | null; studentStatus?: string | null
}
interface Form {
  id?: number; programTermId: string; status?: string; membershipNumber?: string | null; lifeMembershipNumber?: string | null
  joint?: boolean
  guardian1Name: string; guardian1Phone: string; guardian1Email: string
  guardian2Name: string; guardian2Phone: string; guardian2Email: string
  homeAddress: string; suburb: string; postcode: string
  guardiansSameAddress: boolean; guardian2Address: string; guardian2Suburb: string; guardian2Postcode: string
  emergencyContactName: string; emergencyContactMobile: string; emergencyContactRelationship: string
  emergencyContact2Name: string; emergencyContact2Mobile: string; emergencyContact2Relationship: string
  agreementAccepted: boolean; agreementName: string
  children: Kid[]
}

const stripePromise = STRIPE_PUBLISHABLE_KEY ? loadStripe(STRIPE_PUBLISHABLE_KEY) : null
const num = (v: unknown) => Number(v) || 0
const isTrue = (v: unknown) => v === true || v === 1 || v === '1'
const money = (v: number) => `$${v.toFixed(2)}`

const input = 'focus-ring w-full px-3 py-2 rounded-lg border border-ink/15'
const label = 'block text-xs text-ink/50 mb-1'
const s = (v: unknown) => (v == null ? '' : String(v))

const emptyKid = (): Kid => ({
  givenNames: '', familyName: '', dateOfBirth: '', gender: '', yearLevel: '', daySchoolName: '',
  enrolDhammaSchool: true, enrolSinhalaSchool: false, hasMedicalCondition: false, medicalCondition: '', medicalPlanNotes: '',
  onMedication: false, medicationDetails: '', consentEvents: true, consentPhotos: false,
})

function fromServer(e: Record<string, unknown>): Form {
  const kids = (e.children as Record<string, unknown>[]) ?? []
  return {
    id: e.id as number, programTermId: s(e.programTermId), status: s(e.status), membershipNumber: (e.membershipNumber as string) ?? null, lifeMembershipNumber: (e.lifeMembershipNumber as string) ?? null,
    joint: !!(s(e.guardian2Name) || s(e.guardian2Email)),
    guardian1Name: s(e.guardian1Name), guardian1Phone: s(e.guardian1Phone), guardian1Email: s(e.guardian1Email),
    guardian2Name: s(e.guardian2Name), guardian2Phone: s(e.guardian2Phone), guardian2Email: s(e.guardian2Email),
    homeAddress: s(e.homeAddress), suburb: s(e.suburb), postcode: s(e.postcode),
    guardiansSameAddress: e.guardiansSameAddress !== false, guardian2Address: s(e.guardian2Address), guardian2Suburb: s(e.guardian2Suburb), guardian2Postcode: s(e.guardian2Postcode),
    emergencyContactName: s(e.emergencyContactName), emergencyContactMobile: s(e.emergencyContactMobile), emergencyContactRelationship: s(e.emergencyContactRelationship),
    emergencyContact2Name: s(e.emergencyContact2Name), emergencyContact2Mobile: s(e.emergencyContact2Mobile), emergencyContact2Relationship: s(e.emergencyContact2Relationship),
    agreementAccepted: false, agreementName: '',
    children: kids.map((c) => ({
      studentCode: (c.studentCode as string) ?? null, givenNames: s(c.givenNames), familyName: s(c.familyName), dateOfBirth: s(c.dateOfBirth).slice(0, 10), gender: s(c.gender),
      yearLevel: s(c.yearLevel), daySchoolName: s(c.daySchoolName),
      enrolDhammaSchool: c.enrolDhammaSchool === true, enrolSinhalaSchool: c.enrolSinhalaSchool === true,
      hasMedicalCondition: c.hasMedicalCondition === true, medicalCondition: s(c.medicalCondition), medicalPlanNotes: s(c.medicalPlanNotes),
      onMedication: c.onMedication === true, medicationDetails: s(c.medicationDetails),
      consentEvents: c.consentEvents === true, consentPhotos: c.consentPhotos === true,
      dhammaSchoolClass: (c.dhammaSchoolClass as string) ?? null, sinhalaSchoolClass: (c.sinhalaSchoolClass as string) ?? null, studentStatus: (c.studentStatus as string) ?? null,
    })),
  }
}

function blank(termId: string): Form {
  return {
    programTermId: termId, guardian1Name: '', guardian1Phone: '', guardian1Email: '', guardian2Name: '', guardian2Phone: '', guardian2Email: '',
    homeAddress: '', suburb: '', postcode: '', guardiansSameAddress: true, guardian2Address: '', guardian2Suburb: '', guardian2Postcode: '', emergencyContactName: '', emergencyContactMobile: '', emergencyContactRelationship: '',
    emergencyContact2Name: '', emergencyContact2Mobile: '', emergencyContact2Relationship: '', agreementAccepted: false, agreementName: '',
    children: [emptyKid()],
  }
}

const errText = (err: unknown, fallback: string) => {
  const d = (err as { response?: { data?: unknown } })?.response?.data
  return typeof d === 'string' && d ? d : (d as { message?: string } | undefined)?.message ?? fallback
}

export function MyEnrolment() {
  const { user } = useAuth()
  const { settings } = useOrgSettings()
  const [terms, setTerms] = useState<Term[]>([])
  const [mine, setMine] = useState<Record<string, unknown>[]>([])
  const [form, setForm] = useState<Form | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [renewTerm, setRenewTerm] = useState('')
  const [newTerm, setNewTerm] = useState('')
  const [payAvailable, setPayAvailable] = useState(false)
  const [payFor, setPayFor] = useState<{ id: number; clientSecret: string; total: number } | null>(null)
  const [payBusy, setPayBusy] = useState(false)

  function load() {
    api.get<Term[]>('/api/my-enrolments/terms').then((r) => setTerms(r.data))
    api.get<Record<string, unknown>[]>('/api/my-enrolments').then((r) => setMine(r.data))
    api.get<{ onlinePaymentAvailable: boolean }>('/api/my-enrolments/pay-config').then((r) => setPayAvailable(r.data.onlinePaymentAvailable && !!STRIPE_PUBLISHABLE_KEY)).catch(() => setPayAvailable(false))
  }
  useEffect(load, [])

  async function startPay(id: number) {
    setMsg(null); setPayBusy(true)
    try {
      const { data } = await api.post(`/api/my-enrolments/${id}/pay`)
      setPayFor({ id, clientSecret: data.clientSecret, total: data.totalAmount })
    } catch (err) { setMsg({ ok: false, text: errText(err, 'Could not start the payment.') }) }
    finally { setPayBusy(false) }
  }

  function paid() {
    setPayFor(null)
    setMsg({ ok: true, text: 'Payment received. Thank you. A confirmation is on its way to your email, and the office can see your fees are paid.' })
    // The bank confirms to us a moment later, so check again a few times.
    ;[1500, 4000, 8000].forEach((ms) => setTimeout(load, ms))
  }

  const termName = (id: unknown) => terms.find((t) => String(t.id) === String(id))?.name ?? `Year ${id}`
  const enrolledTerms = useMemo(() => new Set(mine.map((e) => String(e.programTermId))), [mine])
  const freeTerms = terms.filter((t) => !enrolledTerms.has(String(t.id)))
  const latest = mine[0]

  function startNew(termId: string) {
    // Always a completely blank form: names and emails are typed in, never copied from the sign-in or an earlier form.
    setForm({ ...blank(termId), joint: true })
    setMsg(null)
  }

  async function renew(id: number) {
    setMsg(null)
    try {
      const { data } = await api.post(`/api/my-enrolments/${id}/renew`, { programTermId: renewTerm })
      setForm(fromServer(data))
      load()
      setMsg({ ok: true, text: 'We copied last year’s details. Please check them, change anything that is different, sign at the bottom and press Submit.' })
    } catch (err) { setMsg({ ok: false, text: errText(err, 'Could not renew.') }) }
  }

  function set<K extends keyof Form>(k: K, v: Form[K]) { setForm((f) => (f ? { ...f, [k]: v } : f)) }
  function setKid(i: number, patch: Partial<Kid>) { setForm((f) => (f ? { ...f, children: f.children.map((c, j) => (j === i ? { ...c, ...patch } : c)) } : f)) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    const problem = checkEnrolment(form.joint === false ? { ...form, guardian2Name: '', guardian2Phone: '', guardian2Email: '', guardiansSameAddress: true } : form, new Date().toISOString().slice(0, 10))
    if (problem) { setMsg({ ok: false, text: problem }); window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    setSaving(true); setMsg(null)
    const solo = form.joint === false
    const body = {
      ...form,
      ...(solo ? { guardian2Name: '', guardian2Phone: '', guardian2Email: '', guardiansSameAddress: true } : {}),
      children: form.children.map((c) => ({
        ...c, dateOfBirth: c.dateOfBirth || null, gender: c.gender || null,
        medicalCondition: c.hasMedicalCondition ? c.medicalCondition : null, medicationDetails: c.onMedication ? c.medicationDetails : null,
      })),
    }
    try {
      if (form.id) await api.put(`/api/my-enrolments/${form.id}`, body)
      else await api.post('/api/my-enrolments', body)
      setForm(null); load()
      setMsg({ ok: true, text: 'Thank you. Your enrolment has been sent to the office. The fees are shown below, and you can pay them here by card or at the office. The office will confirm your enrolment and give you your children’s barcode cards.' })
    } catch (err) { setMsg({ ok: false, text: errText(err, 'Could not save the form. Please check your connection and try again.') }); window.scrollTo({ top: 0, behavior: 'smooth' }) }
    finally { setSaving(false) }
  }

  const f = form
  return (
    <>
    <PageHero compact eyebrow={settings.programsLabel} title="Enrol my children" intro="Enter each guardian's own details. Nothing is filled in for you." />
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-8">
      {msg && <div role="status" className={`rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-sky-50 text-sky-900' : 'bg-red-50 text-red-800'}`}>{msg.text}</div>}

      {!f && (
        <>
          <section className="space-y-3">
            <h2 className="text-xl font-display font-semibold">Your enrolments</h2>
            {mine.length === 0 && <p className="text-ink/60">Nothing on file yet.</p>}
            {mine.map((e) => (
              <div key={String(e.id)} className="bg-white rounded-2xl shadow-sm p-5" data-testid="my-enrolment">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="font-semibold">{termName(e.programTermId)}</div>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-ink/10">{s(e.status)}</span>
                  {e.membershipNumber ? <span className="text-xs text-ink/50">Member No. {s(e.membershipNumber)}</span> : null}
                  {e.lifeMembershipNumber ? <span className="text-xs text-ink/50">Life member No. {s(e.lifeMembershipNumber)}</span> : null}
                </div>
                <ul className="text-sm text-ink/70 mt-2">
                  {((e.children as Record<string, unknown>[]) ?? []).map((c, i) => (
                    <li key={i}>{s(c.givenNames)} {s(c.familyName)} <span className="text-ink/40">· Student ID {s(c.studentCode)}{c.dhammaSchoolClass ? ` · Dhamma: ${s(c.dhammaSchoolClass)}` : ''}{c.sinhalaSchoolClass ? ` · Sinhala: ${s(c.sinhalaSchoolClass)}` : ''}</span></li>
                  ))}
                </ul>
                {(num(e.membershipFeeDue) + num(e.activityFeeDue)) > 0 && (() => {
                  const mDue = isTrue(e.membershipFeePaid) ? 0 : num(e.membershipFeeDue)
                  const aDue = isTrue(e.activityFeePaid) ? 0 : num(e.activityFeeDue)
                  const owing = mDue + aDue
                  const row = (name: string, amount: number, isPaid: boolean, date: unknown) => (
                    <div className="flex justify-between gap-3">
                      <span>{name}</span>
                      <span>{money(amount)} · {isPaid ? <span className="text-emerald-700 font-medium">Paid{date ? ` ${String(date).slice(0, 10)}` : ''}</span> : <span className="text-amber-800 font-medium">Due</span>}</span>
                    </div>
                  )
                  return (
                    <div className="mt-3 rounded-xl bg-ivory p-4 text-sm space-y-1" data-testid="my-fees">
                      <div className="font-medium mb-1">Fees</div>
                      {num(e.membershipFeeDue) > 0 && row('Membership fee (once per family)', num(e.membershipFeeDue), isTrue(e.membershipFeePaid), e.membershipFeePaidDate)}
                      {num(e.activityFeeDue) > 0 && row('Activity fee', num(e.activityFeeDue), isTrue(e.activityFeePaid), e.activityFeePaidDate)}
                      {owing > 0 && e.status !== 'Withdrawn' && (
                        payFor?.id === Number(e.id) ? (
                          <div className="pt-3 space-y-3">
                            <div className="font-medium">Pay {money(payFor.total)} by card</div>
                            {stripePromise && <Elements stripe={stripePromise} options={{ clientSecret: payFor.clientSecret }}><StripeCheckoutForm onSuccess={paid} /></Elements>}
                            <button type="button" onClick={() => setPayFor(null)} className="focus-ring text-sm text-ink/60 underline">Cancel</button>
                          </div>
                        ) : (
                          <div className="pt-2 flex flex-wrap items-center gap-3">
                            {payAvailable
                              ? <button type="button" disabled={payBusy} onClick={() => startPay(Number(e.id))} className="focus-ring bg-brand text-ivory px-5 py-2 rounded-lg font-medium disabled:opacity-50">{payBusy ? 'Starting...' : `Pay ${money(owing)} by card`}</button>
                              : null}
                            <span className="text-ink/60">{payAvailable ? 'Or pay at the office.' : 'Please pay at the office.'}</span>
                          </div>
                        )
                      )}
                      {owing === 0 && <div className="pt-1 text-emerald-700">All fees are paid. Thank you.</div>}
                    </div>
                  )
                })()}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  {e.status !== 'Withdrawn' && <button onClick={() => { setForm(fromServer(e)); setMsg(null) }} className="focus-ring text-brand font-medium">Add a child or change details</button>}
                </div>
              </div>
            ))}
          </section>

          {freeTerms.length > 0 && (
            <section className="bg-white rounded-2xl shadow-sm p-5 space-y-3">
              <h2 className="text-xl font-display font-semibold">{latest ? 'Enrol for another year' : 'Enrol for the first time'}</h2>
              <div className="flex flex-wrap items-center gap-3">
                <select value={renewTerm} onChange={(e) => setRenewTerm(e.target.value)} className={`${input} max-w-xs`} aria-label="Program year">
                  <option value="">Choose a year</option>
                  {freeTerms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {latest
                  ? <button disabled={!renewTerm} onClick={() => renew(Number(latest.id))} className="focus-ring bg-brand text-ivory px-5 py-2 rounded-lg font-medium disabled:opacity-50">Renew with last year&rsquo;s details</button>
                  : <button disabled={!renewTerm} onClick={() => startNew(renewTerm)} className="focus-ring bg-brand text-ivory px-5 py-2 rounded-lg font-medium disabled:opacity-50">Start the enrolment form</button>}
              </div>
              {latest && <p className="text-xs text-ink/50">Your children keep the same student ID and barcode card. You can change anything before you submit.</p>}
            </section>
          )}
          {terms.length > 0 && mine.length > 0 && (
            <section className="bg-white rounded-2xl shadow-sm p-5 space-y-3">
              <h2 className="text-xl font-display font-semibold">Register another person or family</h2>
              <p className="text-sm text-ink/60">Use this for a second guardian who wants their own membership number, or for another family. The form starts empty.</p>
              <div className="flex flex-wrap items-center gap-3">
                <select value={newTerm} onChange={(e) => setNewTerm(e.target.value)} className={`${input} max-w-xs`} aria-label="Program year for the new form">
                  <option value="">Choose a year</option>
                  {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <button disabled={!newTerm} onClick={() => startNew(newTerm)} className="focus-ring bg-brand text-ivory px-5 py-2 rounded-lg font-medium disabled:opacity-50">Start a new blank form</button>
              </div>
            </section>
          )}
          {freeTerms.length === 0 && terms.length === 0 && <p className="text-ink/60">Enrolment is not open at the moment. Please contact the office.</p>}
        </>
      )}

      {f && (
        <form onSubmit={submit} onInput={() => setMsg((m) => (m && !m.ok ? null : m))} onInvalidCapture={() => setMsg((m) => (m && !m.ok ? null : m))} className="space-y-6" data-testid="parent-form">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-display font-semibold">{termName(f.programTermId)}{f.membershipNumber ? ` · Member No. ${f.membershipNumber}` : ''}</h2>
            <button type="button" onClick={() => setForm(null)} className="focus-ring text-sm text-ink/60 underline">Cancel</button>
          </div>

          <fieldset className="bg-white rounded-2xl shadow-sm p-5 grid sm:grid-cols-2 gap-3">
            <legend className="font-display font-semibold px-1">Guardians</legend>
            <div className="sm:col-span-2 space-y-1 text-sm">
              <label className="flex items-start gap-2"><input type="radio" name="joint" className="mt-1" checked={f.joint !== false} onChange={() => set('joint', true)} /> <span><b>Both guardians on one form.</b> One membership number for the family.</span></label>
              <label className="flex items-start gap-2"><input type="radio" name="joint" className="mt-1" checked={f.joint === false} onChange={() => set('joint', false)} /> <span><b>Just one person on this form.</b> The other guardian registers separately and gets their own membership number.</span></label>
            </div>
            <div><label className={label}>Guardian 1 full name</label><input required maxLength={100} value={f.guardian1Name} onChange={(e) => set('guardian1Name', e.target.value)} className={input} /></div>
            <div><label className={label}>Mobile</label><input type="tel" required maxLength={20} value={f.guardian1Phone} inputMode="tel" pattern="[0-9 +()\-]{8,20}" title="Phone number, for example 0412 345 678. Numbers only." onChange={(e) => set('guardian1Phone', e.target.value)} className={input} /></div>
            <div className="sm:col-span-2"><label className={label}>Guardian 1 email</label><input type="email" required maxLength={150} value={f.guardian1Email} onChange={(e) => set('guardian1Email', e.target.value)} className={input} /></div>
            {f.joint !== false && <>
            <div><label className={label}>Guardian 2 full name</label><input maxLength={100} value={f.guardian2Name} onChange={(e) => set('guardian2Name', e.target.value)} className={input} /></div>
            <div><label className={label}>Mobile</label><input type="tel" maxLength={20} value={f.guardian2Phone} inputMode="tel" pattern="[0-9 +()\-]{8,20}" title="Phone number, for example 0412 345 678. Numbers only." onChange={(e) => set('guardian2Phone', e.target.value)} className={input} /></div>
            <div className="sm:col-span-2"><label className={label}>Guardian 2 email (lets them sign in and see this form. They can also register on their own.)</label><input type="email" value={f.guardian2Email} onChange={(e) => set('guardian2Email', e.target.value)} className={input} /></div>
            </>}
            <div className="sm:col-span-2"><label className={label}>Guardian 1 home address</label><input maxLength={200} value={f.homeAddress} onChange={(e) => set('homeAddress', e.target.value)} className={input} /></div>
            <div><label className={label}>Suburb</label><input maxLength={60} value={f.suburb} onChange={(e) => set('suburb', e.target.value)} className={input} /></div>
            <div><label className={label}>Postcode</label><input inputMode="numeric" maxLength={4} pattern="[0-9]{4}" title="4 digits" value={f.postcode} onChange={(e) => set('postcode', e.target.value)} className={input} /></div>
            {f.joint !== false && <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={!f.guardiansSameAddress} onChange={(e) => set('guardiansSameAddress', !e.target.checked)} /> Guardian 2 lives at a different address</label>}
            {f.joint !== false && !f.guardiansSameAddress && <>
              <div className="sm:col-span-2"><label className={label}>Guardian 2 home address</label><input maxLength={200} value={f.guardian2Address} onChange={(e) => set('guardian2Address', e.target.value)} className={input} /></div>
              <div><label className={label}>Guardian 2 suburb</label><input maxLength={60} value={f.guardian2Suburb} onChange={(e) => set('guardian2Suburb', e.target.value)} className={input} /></div>
              <div><label className={label}>Guardian 2 postcode</label><input inputMode="numeric" maxLength={4} pattern="[0-9]{4}" title="4 digits" value={f.guardian2Postcode} onChange={(e) => set('guardian2Postcode', e.target.value)} className={input} /></div>
            </>}
          </fieldset>

          <fieldset className="bg-white rounded-2xl shadow-sm p-5 grid sm:grid-cols-3 gap-3">
            <legend className="font-display font-semibold px-1">Emergency contacts (not the parents)</legend>
            <input placeholder="Contact 1 name" required maxLength={100} value={f.emergencyContactName} onChange={(e) => set('emergencyContactName', e.target.value)} className={input} />
            <input placeholder="Mobile" type="tel" required maxLength={20} value={f.emergencyContactMobile} onChange={(e) => set('emergencyContactMobile', e.target.value)} className={input} />
            <input placeholder="Relationship" value={f.emergencyContactRelationship} onChange={(e) => set('emergencyContactRelationship', e.target.value)} className={input} />
            <input placeholder="Contact 2 name (optional)" maxLength={100} value={f.emergencyContact2Name} onChange={(e) => set('emergencyContact2Name', e.target.value)} className={input} />
            <input placeholder="Mobile" type="tel" maxLength={20} value={f.emergencyContact2Mobile} onChange={(e) => set('emergencyContact2Mobile', e.target.value)} className={input} />
            <input placeholder="Relationship" value={f.emergencyContact2Relationship} onChange={(e) => set('emergencyContact2Relationship', e.target.value)} className={input} />
          </fieldset>

          <label className="flex items-center gap-2 text-sm bg-white rounded-2xl shadow-sm p-4"><input type="checkbox" checked={f.children.length === 0} onChange={(e) => set('children', e.target.checked ? [] : [emptyKid()])} /> I have no children to enrol. I am registering myself only (as a member).</label>
          {f.children.map((c, i) => (
            <fieldset key={i} className="bg-white rounded-2xl shadow-sm p-5 grid sm:grid-cols-2 gap-3" data-testid="parent-child">
              <legend className="font-display font-semibold px-1">Child {i + 1}{c.studentCode ? <span className="ml-2 text-xs font-normal text-ink/50">Student ID {c.studentCode}</span> : null}</legend>
              <div><label className={label}>Given name(s)</label><input required maxLength={100} value={c.givenNames} onChange={(e) => setKid(i, { givenNames: e.target.value })} className={input} /></div>
              <div><label className={label}>Family name</label><input required maxLength={100} value={c.familyName} onChange={(e) => setKid(i, { familyName: e.target.value })} className={input} /></div>
              <div><label className={label}>Date of birth</label><input type="date" required max={new Date().toISOString().slice(0, 10)} min={new Date(new Date().getFullYear() - 21, new Date().getMonth(), new Date().getDate()).toISOString().slice(0, 10)} value={c.dateOfBirth} onChange={(e) => setKid(i, { dateOfBirth: e.target.value })} className={input} /></div>
              <div><label className={label}>Gender</label>
                <select value={c.gender} onChange={(e) => setKid(i, { gender: e.target.value })} className={input}><option value="">Select</option><option>Male</option><option>Female</option></select></div>
              <div><label className={label}>School year level this year</label><input maxLength={20} placeholder="e.g. Prep, Year 3" value={c.yearLevel} onChange={(e) => setKid(i, { yearLevel: e.target.value })} className={input} /></div>
              <div><label className={label}>Day school</label><input maxLength={100} value={c.daySchoolName} onChange={(e) => setKid(i, { daySchoolName: e.target.value })} className={input} /></div>
              <div className="sm:col-span-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={c.enrolDhammaSchool} onChange={(e) => setKid(i, { enrolDhammaSchool: e.target.checked })} /> Dhamma School</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={c.enrolSinhalaSchool} onChange={(e) => setKid(i, { enrolSinhalaSchool: e.target.checked })} /> Sinhala School</label>
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={c.hasMedicalCondition} onChange={(e) => setKid(i, { hasMedicalCondition: e.target.checked })} /> Has a medical condition or allergy</label>
              {c.hasMedicalCondition && <>
                <div><label className={label}>Condition / allergy</label><input value={c.medicalCondition} onChange={(e) => setKid(i, { medicalCondition: e.target.value })} className={input} /></div>
                <div><label className={label}>Plan or instructions</label><input value={c.medicalPlanNotes} onChange={(e) => setKid(i, { medicalPlanNotes: e.target.value })} className={input} /></div>
              </>}
              <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={c.onMedication} onChange={(e) => setKid(i, { onMedication: e.target.checked })} /> Takes regular medication</label>
              {c.onMedication && <div className="sm:col-span-2"><label className={label}>Medication details</label><input value={c.medicationDetails} onChange={(e) => setKid(i, { medicationDetails: e.target.value })} className={input} /></div>}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.consentEvents} onChange={(e) => setKid(i, { consentEvents: e.target.checked })} /> OK to take part in events</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.consentPhotos} onChange={(e) => setKid(i, { consentPhotos: e.target.checked })} /> OK to be photographed</label>
              <div className="sm:col-span-2 text-right">
                {f.children.length > 1 && <button type="button" onClick={() => set('children', f.children.filter((_, j) => j !== i))} className="focus-ring text-sm text-red-700">Remove this child</button>}
              </div>
            </fieldset>
          ))}
          {f.children.length > 0 && f.children.length < 4 && <button type="button" onClick={() => set('children', [...f.children, emptyKid()])} className="focus-ring px-4 py-2 rounded-full border border-ink/20 font-medium">Add another child</button>}

          <fieldset className="bg-white rounded-2xl shadow-sm p-5 space-y-3">
            <legend className="font-display font-semibold px-1">Agreement</legend>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={f.agreementAccepted} onChange={(e) => set('agreementAccepted', e.target.checked)} className="mt-1" />
              <span>I confirm the details above are correct and I accept the code of conduct for students and parents.</span></label>
            <div><label className={label}>Type your full name to sign</label><input required value={f.agreementName} onChange={(e) => set('agreementName', e.target.value)} className={input} /></div>
          </fieldset>

          {msg && !msg.ok && <p role="alert" className="rounded-xl px-4 py-3 text-sm bg-red-50 text-red-800 mb-3">Not saved yet: {msg.text}</p>}
          <button disabled={saving} className="focus-ring bg-brand text-ivory px-6 py-3 rounded-lg font-medium disabled:opacity-50">{saving ? 'Sending...' : 'Submit to the office'}</button>
          <p className="text-xs text-ink/50">The office sets classes and fees and will confirm your enrolment. Student IDs and barcode cards are issued by the office.</p>
        </form>
      )}
    </div>
    </>
  )
}
