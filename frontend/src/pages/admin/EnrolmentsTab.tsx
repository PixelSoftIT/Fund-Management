import { useEffect, useMemo, useState } from 'react'
import { checkEnrolment } from '../../lib/enrolmentRules'
import { api } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useOrgSettings } from '../../context/OrgSettingsContext'

// Student enrolment form master data: one family per form (Sections A, B, E and the office-use
// box) with up to four children (Sections C and D). Same layout as the Members/Contacts
// screens: the capture form on the left, the saved records on the right.

interface Term { id: number; name: string; startDate: string }
interface Level { id: number; name: string }
interface ProgramClass { id: number; name: string; schoolType: string }
interface Household { id: number; householdName: string }
interface Contact { id: number; firstName: string; lastName: string; email: string | null; phone: string | null }
interface Fee { membershipFee: number; activityFeePerChild: number; activityFeeMultiChildTotal: number | null }

interface Summary {
  id: number
  programTermId: number
  programTermName: string
  status: string
  guardian1Name: string
  guardian1Email: string | null
  guardian1Phone: string | null
  childNames: string
  childCount: number
  membershipNumber: string | null
  lifeMembershipNumber?: string | null
  memberType?: string | null
  membershipFeePaid: boolean
  activityFeePaid: boolean
  membershipFeeDue: number
  activityFeeDue: number
}

interface ChildForm {
  enrolDhammaSchool: boolean
  enrolSinhalaSchool: boolean
  studentStatus: string
  studentCode: string
  givenNames: string
  familyName: string
  dateOfBirth: string
  gender: string
  daySchoolName: string
  yearLevel: string
  residentialStatus: string
  residentialStatusOther: string
  sinhalaCurrentlyEnrolledElsewhere: boolean | null
  sinhalaCurrentSchool: string
  sinhalaEverEnrolledElsewhere: boolean | null
  sinhalaPreviousSchool: string
  hasMedicalCondition: boolean
  medicalCondition: string
  medicalPlanAttached: boolean
  medicalPlanNotes: string
  childAddress: string
  childSuburb: string
  childPostcode: string
  onMedication: boolean
  medicationDetails: string
  consentEvents: boolean
  consentPhotos: boolean
  dhammaSchoolClass: string
  sinhalaSchoolClass: string
}

interface EnrolForm {
  programTermId: string
  status: string
  householdId: string
  contactId: string
  guardian1Name: string
  guardian1Phone: string
  guardian1Email: string
  guardian2Name: string
  guardian2Phone: string
  guardian2Email: string
  homeAddress: string
  suburb: string
  postcode: string
  guardiansSameAddress: boolean
  guardian2Address: string
  guardian2Suburb: string
  guardian2Postcode: string
  emergencyContactName: string
  emergencyContactMobile: string
  emergencyContactRelationship: string
  emergencyContact2Name: string
  emergencyContact2Mobile: string
  emergencyContact2Relationship: string
  enrolledBy: string
  agreementAccepted: boolean
  agreementName: string
  agreementDate: string
  membershipNumber: string
  lifeMembershipNumber: string
  memberType: string
  membershipFeePaid: boolean
  membershipFeePaidDate: string
  activityFeePaid: boolean
  activityFeePaidDate: string
  officeComment: string
  children: ChildForm[]
}

const STATUSES = ['Draft', 'Submitted', 'Approved', 'Withdrawn']
const RESIDENTIAL = ['Australian / NZ citizen', 'Permanent resident', 'Full fee-paying international student', 'Other']
const CATEGORIES = ['General', 'Payments', 'Events', 'Meetings', 'Finance', 'Urgent']
const CHANNELS = ['Email', 'Sms', 'Both']

const input = 'focus-ring w-full px-3 py-2 rounded-lg border border-ink/15'
const smallLabel = 'block text-xs text-ink/50 mb-1'

function emptyChild(): ChildForm {
  return {
    enrolDhammaSchool: true, enrolSinhalaSchool: false, studentStatus: '', studentCode: '', givenNames: '', familyName: '',
    dateOfBirth: '', gender: '', daySchoolName: '', yearLevel: '', residentialStatus: '', residentialStatusOther: '',
    sinhalaCurrentlyEnrolledElsewhere: null, sinhalaCurrentSchool: '', sinhalaEverEnrolledElsewhere: null, sinhalaPreviousSchool: '',
    hasMedicalCondition: false, medicalCondition: '', medicalPlanAttached: false, medicalPlanNotes: '', childAddress: '', childSuburb: '', childPostcode: '',
    onMedication: false, medicationDetails: '',
    consentEvents: false, consentPhotos: false, dhammaSchoolClass: '', sinhalaSchoolClass: '',
  }
}

function emptyForm(termId: string): EnrolForm {
  return {
    programTermId: termId, status: 'Submitted', householdId: '', contactId: '',
    guardian1Name: '', guardian1Phone: '', guardian1Email: '', guardian2Name: '', guardian2Phone: '', guardian2Email: '',
    homeAddress: '', suburb: '', postcode: '', guardiansSameAddress: true, guardian2Address: '', guardian2Suburb: '', guardian2Postcode: '',
    emergencyContactName: '', emergencyContactMobile: '', emergencyContactRelationship: '',
    emergencyContact2Name: '', emergencyContact2Mobile: '', emergencyContact2Relationship: '', enrolledBy: '',
    agreementAccepted: false, agreementName: '', agreementDate: '',
    membershipNumber: '', lifeMembershipNumber: '', memberType: '', membershipFeePaid: false, membershipFeePaidDate: '', activityFeePaid: false, activityFeePaidDate: '',
    officeComment: '', children: [emptyChild()],
  }
}

const orNull = (v: string) => (v.trim() === '' ? null : v.trim())
const s = (v: string | null | undefined) => v ?? ''

// Same rule as the server: one child pays the per-child fee; two or more pay the flat family
// total (or per-child x count when no flat total is set).
function computeFees(fee: Fee | null, childCount: number) {
  if (!fee || childCount <= 0) return { membership: 0, activity: 0 }
  const activity = childCount === 1
    ? fee.activityFeePerChild
    : fee.activityFeeMultiChildTotal ?? fee.activityFeePerChild * childCount
  return { membership: fee.membershipFee, activity }
}

function YesNo({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <div className="flex gap-4 text-sm">
      <label className="flex items-center gap-1"><input type="radio" checked={value === true} onChange={() => onChange(true)} /> Yes</label>
      <label className="flex items-center gap-1"><input type="radio" checked={value !== true} onChange={() => onChange(false)} /> No</label>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="font-display text-lg font-semibold border-b border-ink/10 pb-1 mt-2">{children}</h3>
}

export function EnrolmentsTab() {
  const { settings } = useOrgSettings()
  const { isAdmin, user: me } = useAuth()

  const [terms, setTerms] = useState<Term[]>([])
  const [levels, setLevels] = useState<Level[]>([])
  const [classes, setClasses] = useState<ProgramClass[]>([])
  const [households, setHouseholds] = useState<Household[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [list, setList] = useState<Summary[]>([])
  const [filterTerm, setFilterTerm] = useState('')
  const [search, setSearch] = useState('')

  const [form, setForm] = useState<EnrolForm>(emptyForm(''))
  const [editingId, setEditingId] = useState<number | null>(null)
  const [fee, setFee] = useState<Fee | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [emailFor, setEmailFor] = useState<number | null>(null)
  const [emailTo, setEmailTo] = useState('')
  const [notifyFor, setNotifyFor] = useState<number | null>(null)
  const [notifyForm, setNotifyForm] = useState({ category: 'General', channel: 'Email', subject: '', body: '' })
  const [listMsg, setListMsg] = useState<string | null>(null)
  const [lifeInfo, setLifeInfo] = useState<{ total: number; rows: { id: number; lifeMemberNumber: string; fullName: string | null; email: string | null }[] } | null>(null)
  const [lifeSearch, setLifeSearch] = useState('')
  const [lifeMsg, setLifeMsg] = useState<string | null>(null)
  const [lifeBusy, setLifeBusy] = useState(false)
  const [renewFor, setRenewFor] = useState<number | null>(null)
  const [renewTerm, setRenewTerm] = useState('')
  const [returning, setReturning] = useState<Record<number, { studentCode: string; lastTerm: string | null } | null>>({})

  const [feeForm, setFeeForm] = useState({ membershipFee: '', activityFeePerChild: '', activityFeeMultiChildTotal: '' })
  const [classForm, setClassForm] = useState({ name: '', schoolType: 'Dhamma', sortOrder: '' })
  const [setupMsg, setSetupMsg] = useState<string | null>(null)

  const label = settings.programsLabel

  // Looks each child up by name and date of birth, so a student from an earlier year is recognised and keeps their code.
  const childKey = form.children.map((c) => `${c.givenNames}|${c.familyName}|${c.dateOfBirth}`).join('~')
  useEffect(() => {
    if (!form.programTermId) return
    const t = setTimeout(() => {
      form.children.forEach((c, i) => {
        if (!c.givenNames.trim() || !c.familyName.trim() || !c.dateOfBirth) { setReturning((r) => ({ ...r, [i]: null })); return }
        const params = new URLSearchParams({ givenNames: c.givenNames, familyName: c.familyName, dateOfBirth: c.dateOfBirth, programTermId: form.programTermId })
        if (editingId) params.set('enrolmentId', String(editingId))
        api.get<{ found: boolean; studentCode?: string; lastTerm?: string | null }>(`/api/enrolments/returning?${params.toString()}`)
          .then((res) => setReturning((r) => ({ ...r, [i]: res.data.found ? { studentCode: res.data.studentCode!, lastTerm: res.data.lastTerm ?? null } : null })))
          .catch(() => undefined)
      })
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childKey, form.programTermId, editingId])

  async function renew(id: number) {
    setListMsg(null)
    try {
      const { data } = await api.post(`/api/enrolments/${id}/renew`, { programTermId: renewTerm })
      setRenewFor(null)
      loadList()
      await edit(data.id)
      setMsg('Renewed. Check the details, update the year level and classes, then save. Membership number and student codes are carried over.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err: unknown) {
      const d = (err as { response?: { data?: unknown } })?.response?.data
      setListMsg(typeof d === 'string' ? d : (d as { message?: string })?.message ?? 'Could not renew this enrolment.')
    }
  }

  function loadList() {
    const params = new URLSearchParams()
    if (filterTerm) params.set('programTermId', filterTerm)
    if (search.trim()) params.set('search', search.trim())
    api.get<Summary[]>(`/api/enrolments?${params.toString()}`)
      .then((res) => { setList(res.data); setListMsg((m) => (m && m.startsWith('Could not load') ? null : m)) })
      .catch((err) => {
        const d = (err as { response?: { status?: number; data?: unknown } })?.response
        setListMsg(`Could not load the forms${d?.status ? ` (error ${d.status})` : ' (the website could not reach the server)'}. Refresh the page and sign in again. If it keeps happening, send this message to support.`)
      })
  }
  function loadLife(q = lifeSearch) {
    api.get(`/api/enrolments/life-members?search=${encodeURIComponent(q)}`).then((res) => setLifeInfo(res.data)).catch(() => undefined)
  }
  async function lookupLife() {
    const params = new URLSearchParams({ number: form.lifeMembershipNumber, email: form.guardian1Email, email2: form.guardian2Email })
    try {
      const { data } = await api.get<{ found: boolean; lifeMemberNumber?: string; fullName?: string | null }>(`/api/enrolments/life-members/lookup?${params.toString()}`)
      if (data.found) { setField('lifeMembershipNumber', data.lifeMemberNumber ?? ''); setMsg(`Life member found: ${data.lifeMemberNumber}${data.fullName ? ' (' + data.fullName + ')' : ''}.`) }
      else setMsg('No life member found for that number or those email addresses. Leave it blank if the family are not life members.')
    } catch { setMsg('Could not look up life members.') }
  }
  // Minimal CSV reader (quoted fields, commas, tabs) for the old database's export.
  function parseCsv(text: string): string[][] {
    const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false
    const delim = text.split('\n')[0].includes('\t') ? '\t' : ','
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c }
      else if (c === '"') q = true
      else if (c === delim) { row.push(cur); cur = '' }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = [] }
      else cur += c
    }
    row.push(cur); if (row.some((x) => x.trim())) rows.push(row)
    return rows
  }
  async function importLife(file: File | undefined) {
    if (!file) return
    setLifeMsg(null)
    const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ''))
    const head = (rows[0] ?? []).map((x) => x.trim().toLowerCase())
    const col = (...names: string[]) => head.findIndex((x) => names.some((n) => x === n || x.replace(/[^a-z]/g, '') === n.replace(/[^a-z]/g, '')))
    const ci = { number: col('number', 'life member number', 'membership number', 'member no'), name: col('name', 'full name', 'fullname'), email: col('email'), phone: col('phone', 'mobile'), address: col('address') }
    if (ci.number < 0) { setLifeMsg('The first row must name the columns: number, name, email, phone, address. At least "number" is needed.'); return }
    const pick = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
    const body = rows.slice(1).map((r) => ({ number: pick(r, ci.number), name: pick(r, ci.name), email: pick(r, ci.email), phone: pick(r, ci.phone), address: pick(r, ci.address) }))
    setLifeBusy(true)
    try {
      const { data } = await api.post('/api/enrolments/life-members/import', { rows: body })
      setLifeMsg(`Imported ${data.imported} life members (${data.added} new, ${data.updated} updated${data.skipped ? ', ' + data.skipped + ' rows skipped' : ''}). ${data.total} on file.`)
      loadLife('')
    } catch (e: any) { setLifeMsg(e?.response?.data || 'Import failed.') }
    finally { setLifeBusy(false) }
  }
  function loadClasses() { api.get<ProgramClass[]>('/api/enrolments/classes').then((res) => setClasses(res.data)) }

  useEffect(() => {
    api.get<Term[]>('/api/program-terms').then((res) => {
      setTerms(res.data)
      if (res.data.length) setForm((f) => (f.programTermId ? f : { ...f, programTermId: String(res.data[0].id) }))
    })
    api.get<Level[]>('/api/program-terms/levels').then((res) => setLevels(res.data)).catch(() => undefined)
    // Linking to existing member households / non-member contacts is optional; ignore if not permitted
    api.get<Household[]>('/api/members/households').then((res) => setHouseholds(res.data)).catch(() => undefined)
    api.get<Contact[]>('/api/contacts').then((res) => setContacts(res.data)).catch(() => undefined)
    loadClasses()
  }, [])

  useEffect(loadList, [filterTerm, search])

  // Fee schedule for the term chosen on the form (drives the amounts due shown in the office box)
  useEffect(() => {
    if (!form.programTermId) { setFee(null); return }
    api.get<Fee>(`/api/enrolments/fees/${form.programTermId}`).then((res) => setFee(res.data))
  }, [form.programTermId])

  // The setup panel edits the fee schedule of the filter term, falling back to the form's term
  const setupTermId = filterTerm || form.programTermId
  useEffect(() => {
    if (!setupTermId) return
    api.get<Fee>(`/api/enrolments/fees/${setupTermId}`).then((res) => {
      setFeeForm({
        membershipFee: String(res.data.membershipFee),
        activityFeePerChild: String(res.data.activityFeePerChild),
        activityFeeMultiChildTotal: res.data.activityFeeMultiChildTotal == null ? '' : String(res.data.activityFeeMultiChildTotal),
      })
    })
  }, [setupTermId])

  const dhammaClasses = useMemo(() => classes.filter((c) => c.schoolType === 'Dhamma'), [classes])
  const sinhalaClasses = useMemo(() => classes.filter((c) => c.schoolType === 'Sinhala'), [classes])
  const due = computeFees(fee, form.children.length)

  function setField<K extends keyof EnrolForm>(key: K, value: EnrolForm[K]) { setForm((f) => ({ ...f, [key]: value })) }
  function setChild(index: number, patch: Partial<ChildForm>) {
    setForm((f) => ({ ...f, children: f.children.map((c, i) => (i === index ? { ...c, ...patch } : c)) }))
  }
  function setChildCount(count: number) {
    setForm((f) => {
      const kids = f.children.slice(0, count)
      while (kids.length < count) kids.push(emptyChild())
      return { ...f, children: kids }
    })
  }

  function pickContact(id: string) {
    setField('contactId', id)
    const c = contacts.find((x) => String(x.id) === id)
    if (c) {
      setForm((f) => ({
        ...f,
        contactId: id,
        guardian1Name: f.guardian1Name || `${c.firstName} ${c.lastName}`,
        guardian1Email: f.guardian1Email || s(c.email),
        guardian1Phone: f.guardian1Phone || s(c.phone),
      }))
    }
  }
  function pickHousehold(id: string) {
    setField('householdId', id)
    const h = households.find((x) => String(x.id) === id)
    if (h) setForm((f) => ({ ...f, householdId: id, guardian1Name: f.guardian1Name || h.householdName }))
  }

  function resetForm() {
    setEditingId(null)
    setForm(emptyForm(terms.length ? String(terms[0].id) : ''))
    setMsg(null)
  }

  async function edit(id: number) {
    setMsg(null)
    const { data } = await api.get(`/api/enrolments/${id}`)
    setEditingId(id)
    setForm({
      programTermId: String(data.programTermId), status: data.status,
      householdId: data.householdId ? String(data.householdId) : '', contactId: data.contactId ? String(data.contactId) : '',
      guardian1Name: s(data.guardian1Name), guardian1Phone: s(data.guardian1Phone), guardian1Email: s(data.guardian1Email),
      guardian2Name: s(data.guardian2Name), guardian2Phone: s(data.guardian2Phone), guardian2Email: s(data.guardian2Email),
      homeAddress: s(data.homeAddress), suburb: s(data.suburb), postcode: s(data.postcode),
      guardiansSameAddress: data.guardiansSameAddress !== false, guardian2Address: s(data.guardian2Address), guardian2Suburb: s(data.guardian2Suburb), guardian2Postcode: s(data.guardian2Postcode),
      emergencyContactName: s(data.emergencyContactName), emergencyContactMobile: s(data.emergencyContactMobile),
      emergencyContactRelationship: s(data.emergencyContactRelationship),
      emergencyContact2Name: s(data.emergencyContact2Name), emergencyContact2Mobile: s(data.emergencyContact2Mobile),
      emergencyContact2Relationship: s(data.emergencyContact2Relationship), enrolledBy: s(data.enrolledBy),
      agreementAccepted: !!data.agreementAccepted, agreementName: s(data.agreementName), agreementDate: s(data.agreementDate),
      membershipNumber: s(data.membershipNumber), lifeMembershipNumber: s(data.lifeMembershipNumber), memberType: s(data.memberType), membershipFeePaid: !!data.membershipFeePaid, membershipFeePaidDate: s(data.membershipFeePaidDate),
      activityFeePaid: !!data.activityFeePaid, activityFeePaidDate: s(data.activityFeePaidDate), officeComment: s(data.officeComment),
      children: (data.children as Record<string, unknown>[]).map((c) => ({
        enrolDhammaSchool: !!c.enrolDhammaSchool, enrolSinhalaSchool: !!c.enrolSinhalaSchool,
        studentStatus: s(c.studentStatus as string), studentCode: s(c.studentCode as string), givenNames: s(c.givenNames as string), familyName: s(c.familyName as string),
        dateOfBirth: s(c.dateOfBirth as string), gender: s(c.gender as string), daySchoolName: s(c.daySchoolName as string),
        yearLevel: s(c.yearLevel as string), residentialStatus: s(c.residentialStatus as string),
        residentialStatusOther: s(c.residentialStatusOther as string),
        sinhalaCurrentlyEnrolledElsewhere: (c.sinhalaCurrentlyEnrolledElsewhere as boolean | null) ?? null,
        sinhalaCurrentSchool: s(c.sinhalaCurrentSchool as string),
        sinhalaEverEnrolledElsewhere: (c.sinhalaEverEnrolledElsewhere as boolean | null) ?? null,
        sinhalaPreviousSchool: s(c.sinhalaPreviousSchool as string),
        hasMedicalCondition: !!c.hasMedicalCondition, medicalCondition: s(c.medicalCondition as string),
        medicalPlanAttached: !!c.medicalPlanAttached, medicalPlanNotes: s(c.medicalPlanNotes as string),
        childAddress: s(c.childAddress as string), childSuburb: s(c.childSuburb as string), childPostcode: s(c.childPostcode as string),
        onMedication: !!c.onMedication, medicationDetails: s(c.medicationDetails as string),
        consentEvents: !!c.consentEvents, consentPhotos: !!c.consentPhotos,
        dhammaSchoolClass: s(c.dhammaSchoolClass as string), sinhalaSchoolClass: s(c.sinhalaSchoolClass as string),
      })),
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function payload() {
    return {
      programTermId: Number(form.programTermId),
      status: form.status,
      householdId: form.householdId ? Number(form.householdId) : null,
      contactId: form.contactId ? Number(form.contactId) : null,
      guardian1Name: form.guardian1Name,
      guardian1Phone: orNull(form.guardian1Phone), guardian1Email: orNull(form.guardian1Email),
      guardian2Name: orNull(form.guardian2Name), guardian2Phone: orNull(form.guardian2Phone), guardian2Email: orNull(form.guardian2Email),
      homeAddress: orNull(form.homeAddress), suburb: orNull(form.suburb), postcode: orNull(form.postcode),
      guardiansSameAddress: form.guardiansSameAddress, guardian2Address: orNull(form.guardian2Address), guardian2Suburb: orNull(form.guardian2Suburb), guardian2Postcode: orNull(form.guardian2Postcode),
      emergencyContactName: orNull(form.emergencyContactName), emergencyContactMobile: orNull(form.emergencyContactMobile),
      emergencyContactRelationship: orNull(form.emergencyContactRelationship),
      emergencyContact2Name: orNull(form.emergencyContact2Name), emergencyContact2Mobile: orNull(form.emergencyContact2Mobile),
      emergencyContact2Relationship: orNull(form.emergencyContact2Relationship), enrolledBy: orNull(form.enrolledBy),
      agreementAccepted: form.agreementAccepted, agreementName: orNull(form.agreementName), agreementDate: orNull(form.agreementDate),
      membershipFeePaid: form.membershipFeePaid, membershipFeePaidDate: orNull(form.membershipFeePaidDate),
      activityFeePaid: form.activityFeePaid, activityFeePaidDate: orNull(form.activityFeePaidDate),
      officeComment: orNull(form.officeComment), lifeMembershipNumber: orNull(form.lifeMembershipNumber), memberType: form.memberType === 'Member' ? 'Member' : null,
      children: form.children.map((c, i) => ({
        position: i + 1,
        enrolDhammaSchool: c.enrolDhammaSchool, enrolSinhalaSchool: c.enrolSinhalaSchool,
        studentStatus: orNull(c.studentStatus), givenNames: c.givenNames, familyName: c.familyName,
        dateOfBirth: orNull(c.dateOfBirth), gender: orNull(c.gender), daySchoolName: orNull(c.daySchoolName),
        yearLevel: orNull(c.yearLevel), residentialStatus: orNull(c.residentialStatus), residentialStatusOther: orNull(c.residentialStatusOther),
        sinhalaCurrentlyEnrolledElsewhere: c.sinhalaCurrentlyEnrolledElsewhere, sinhalaCurrentSchool: orNull(c.sinhalaCurrentSchool),
        sinhalaEverEnrolledElsewhere: c.sinhalaEverEnrolledElsewhere, sinhalaPreviousSchool: orNull(c.sinhalaPreviousSchool),
        hasMedicalCondition: c.hasMedicalCondition, medicalCondition: orNull(c.medicalCondition), medicalPlanAttached: c.medicalPlanAttached, medicalPlanNotes: orNull(c.medicalPlanNotes),
        childAddress: orNull(c.childAddress), childSuburb: orNull(c.childSuburb), childPostcode: orNull(c.childPostcode),
        onMedication: c.onMedication, medicationDetails: orNull(c.medicationDetails),
        consentEvents: c.consentEvents, consentPhotos: c.consentPhotos,
        dhammaSchoolClass: orNull(c.dhammaSchoolClass), sinhalaSchoolClass: orNull(c.sinhalaSchoolClass),
      })),
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    if (!form.programTermId) { setMsg('Choose a program year first.'); return }
    const problem = checkEnrolment(payload(), new Date().toISOString().slice(0, 10))
    if (problem) { setMsg(problem); return }
    setSaving(true)
    try {
      if (editingId) await api.put(`/api/enrolments/${editingId}`, payload())
      else await api.post('/api/enrolments', payload())
      setMsg(editingId ? 'Enrolment updated.' : 'Enrolment saved.')
      // Always start a clean form afterwards, so an edited family's details can't leak into the next entry.
      setForm(emptyForm(form.programTermId))
      setEditingId(null)
      loadList()
    } catch (err: unknown) {
      const text = (err as { response?: { data?: unknown } })?.response?.data
      setMsg(typeof text === 'string' ? text : 'Could not save the enrolment. Check the required fields.')
    } finally {
      setSaving(false)
    }
  }

  async function download(url: string, fileName: string) {
    setListMsg(null)
    try {
      const res = await api.get(url, { responseType: 'blob' })
      const blobUrl = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = fileName
      a.click()
      URL.revokeObjectURL(blobUrl)
    } catch {
      setListMsg('Could not generate the PDF.')
    }
  }

  async function sendEmail(id: number) {
    setListMsg(null)
    try {
      await api.post(`/api/enrolments/${id}/email`, { toEmail: orNull(emailTo) })
      setListMsg('Enrolment form emailed.')
      setEmailFor(null)
      setEmailTo('')
    } catch (err: unknown) {
      const text = (err as { response?: { data?: unknown } })?.response?.data
      setListMsg(typeof text === 'string' ? text : 'Could not send the email.')
    }
  }

  async function sendNotification(id: number) {
    setListMsg(null)
    try {
      const { data } = await api.post(`/api/enrolments/${id}/notify`, notifyForm)
      setListMsg(`Notification sent to ${data.recipientCount} recipient(s)${data.failureCount ? `, ${data.failureCount} failed` : ''}.`)
      setNotifyFor(null)
      setNotifyForm({ category: 'General', channel: 'Email', subject: '', body: '' })
    } catch (err: unknown) {
      const text = (err as { response?: { data?: unknown } })?.response?.data
      setListMsg(typeof text === 'string' ? text : 'Could not send the notification.')
    }
  }

  async function syncGroup() {
    const termId = filterTerm || form.programTermId
    if (!termId) return
    setListMsg(null)
    try {
      const { data } = await api.post('/api/enrolments/sync-notification-group', { programTermId: Number(termId) })
      setListMsg(`Notification group "${data.groupName}" updated with ${data.recipientCount} recipient(s). Message it from the Notifications tab.`)
    } catch {
      setListMsg('Could not update the notification group.')
    }
  }

  async function remove(id: number) {
    if (!window.confirm('Delete this enrolment form? This cannot be undone.')) return
    await api.delete(`/api/enrolments/${id}`)
    if (editingId === id) resetForm()
    loadList()
  }

  async function saveFees(e: React.FormEvent) {
    e.preventDefault()
    setSetupMsg(null)
    try {
      await api.put(`/api/enrolments/fees/${setupTermId}`, {
        membershipFee: Number(feeForm.membershipFee || 0),
        activityFeePerChild: Number(feeForm.activityFeePerChild || 0),
        activityFeeMultiChildTotal: feeForm.activityFeeMultiChildTotal === '' ? null : Number(feeForm.activityFeeMultiChildTotal),
      })
      setSetupMsg('Fees saved.')
      if (setupTermId === form.programTermId) api.get<Fee>(`/api/enrolments/fees/${setupTermId}`).then((res) => setFee(res.data))
      loadList()
    } catch {
      setSetupMsg('Could not save the fees.')
    }
  }

  async function addClass(e: React.FormEvent) {
    e.preventDefault()
    setSetupMsg(null)
    try {
      await api.post('/api/enrolments/classes', { name: classForm.name, schoolType: classForm.schoolType, sortOrder: Number(classForm.sortOrder || 0) })
      setClassForm({ name: '', schoolType: classForm.schoolType, sortOrder: '' })
      loadClasses()
    } catch {
      setSetupMsg('Could not add the class.')
    }
  }

  async function removeClass(id: number) {
    await api.delete(`/api/enrolments/classes/${id}`)
    loadClasses()
  }

  const termName = (id: string) => terms.find((t) => String(t.id) === id)?.name ?? ''

  return (
    <div className="space-y-6">
      <div className="grid xl:grid-cols-2 gap-6">
        {/* ---------------- Capture form ---------------- */}
        <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
          <h2 className="font-display text-xl font-semibold mb-1">{editingId ? 'Edit enrolment form' : `New ${label} enrolment form`}</h2>
          <p className="text-sm text-ink/50 mb-4">One form per family, or one form for an adult registering alone (0 children). Enter what is on the signed paper form. Up to four children.</p>

          <form onSubmit={save} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={smallLabel}>Program year</label>
                <select required value={form.programTermId} onChange={(e) => setField('programTermId', e.target.value)} className={input}>
                  <option value="">Select…</option>
                  {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className={smallLabel}>Status</label>
                <select value={form.status} onChange={(e) => setField('status', e.target.value)} className={input}>
                  {STATUSES.map((x) => <option key={x}>{x}</option>)}
                </select>
              </div>
              <div>
                <label className={smallLabel}>Temple member household (optional)</label>
                <select value={form.householdId} onChange={(e) => pickHousehold(e.target.value)} className={input}>
                  <option value="">Not linked</option>
                  {households.map((h) => <option key={h.id} value={h.id}>{h.householdName}</option>)}
                </select>
              </div>
              <div>
                <label className={smallLabel}>Non-member contact (optional)</label>
                <select value={form.contactId} onChange={(e) => pickContact(e.target.value)} className={input}>
                  <option value="">Not linked</option>
                  {contacts.map((c) => <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className={smallLabel}>Number of children enrolling</label>
              <select value={form.children.length} onChange={(e) => setChildCount(Number(e.target.value))} className={`${input} max-w-[8rem]`}>
                {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 0 ? '0 (adult registering alone)' : n}</option>)}
              </select>
            </div>

            <SectionTitle>Section A: family details</SectionTitle>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className={`${smallLabel} sm:col-span-2 mb-0`}>Membership No. (issued automatically)</label>
              <input readOnly disabled placeholder="Assigned automatically when you save" value={form.membershipNumber} className={`${input} sm:col-span-2 bg-ink/5 text-ink/70`} />
              <div className="sm:col-span-3 grid sm:grid-cols-3 gap-3 items-start">
                <select aria-label="Membership type" value={form.lifeMembershipNumber.trim() ? 'Life member' : form.memberType === 'Member' ? 'Member' : 'Non-member'}
                  disabled={!!form.lifeMembershipNumber.trim()} onChange={(e) => setField('memberType', e.target.value)} className={input}>
                  {form.lifeMembershipNumber.trim() && <option>Life member</option>}
                  <option>Member</option>
                  <option>Non-member</option>
                </select>
                <input aria-label="Life member number" placeholder="Life member No. (old number), blank if not" value={form.lifeMembershipNumber} onChange={(e) => setField('lifeMembershipNumber', e.target.value)} className={input} />
                <button type="button" onClick={lookupLife} className="focus-ring px-3 py-2 rounded-lg border border-ink/15 text-sm bg-white">Look up life member</button>
              </div>
              <input required placeholder="Guardian 1 full name" value={form.guardian1Name} onChange={(e) => setField('guardian1Name', e.target.value)} className={`${input} sm:col-span-2`} />
              <input placeholder="Phone" value={form.guardian1Phone} onChange={(e) => setField('guardian1Phone', e.target.value)} className={input} />
              <input type="email" placeholder="Email" value={form.guardian1Email} onChange={(e) => setField('guardian1Email', e.target.value)} className={input} />
              <input placeholder="Guardian 2 full name" value={form.guardian2Name} onChange={(e) => setField('guardian2Name', e.target.value)} className={`${input} sm:col-span-2`} />
              <input placeholder="Phone" value={form.guardian2Phone} onChange={(e) => setField('guardian2Phone', e.target.value)} className={input} />
              <input type="email" placeholder="Email" value={form.guardian2Email} onChange={(e) => setField('guardian2Email', e.target.value)} className={input} />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input placeholder="Guardian 1 home address" value={form.homeAddress} onChange={(e) => setField('homeAddress', e.target.value)} className={`${input} sm:col-span-3`} />
              <input placeholder="Suburb" value={form.suburb} onChange={(e) => setField('suburb', e.target.value)} className={`${input} sm:col-span-2`} />
              <input placeholder="Postcode" value={form.postcode} onChange={(e) => setField('postcode', e.target.value)} className={input} />
              <label className="sm:col-span-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={!form.guardiansSameAddress} onChange={(e) => setField('guardiansSameAddress', !e.target.checked)} /> Guardian 2 lives at a different address</label>
              {!form.guardiansSameAddress && <>
                <input placeholder="Guardian 2 home address" value={form.guardian2Address} onChange={(e) => setField('guardian2Address', e.target.value)} className={`${input} sm:col-span-3`} />
                <input placeholder="Guardian 2 suburb" value={form.guardian2Suburb} onChange={(e) => setField('guardian2Suburb', e.target.value)} className={`${input} sm:col-span-2`} />
                <input placeholder="Guardian 2 postcode" value={form.guardian2Postcode} onChange={(e) => setField('guardian2Postcode', e.target.value)} className={input} />
              </>}
            </div>

            <SectionTitle>Section B: emergency contact</SectionTitle>
            <p className="text-xs text-ink/50 -mt-2">Must be a responsible adult other than the parents or guardians.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className={`${smallLabel} sm:col-span-2 mb-0`}>Emergency contact 1</div>
              <input placeholder="Name" value={form.emergencyContactName} onChange={(e) => setField('emergencyContactName', e.target.value)} className={`${input} sm:col-span-2`} />
              <input placeholder="Mobile" value={form.emergencyContactMobile} onChange={(e) => setField('emergencyContactMobile', e.target.value)} className={input} />
              <input placeholder="Relationship" value={form.emergencyContactRelationship} onChange={(e) => setField('emergencyContactRelationship', e.target.value)} className={input} />
              <div className={`${smallLabel} sm:col-span-2 mb-0`}>Emergency contact 2 (optional)</div>
              <input placeholder="Second contact: name" value={form.emergencyContact2Name} onChange={(e) => setField('emergencyContact2Name', e.target.value)} className={`${input} sm:col-span-2`} />
              <input placeholder="Second contact: mobile" value={form.emergencyContact2Mobile} onChange={(e) => setField('emergencyContact2Mobile', e.target.value)} className={input} />
              <input placeholder="Second contact: relationship" value={form.emergencyContact2Relationship} onChange={(e) => setField('emergencyContact2Relationship', e.target.value)} className={input} />
            </div>

            <SectionTitle>Sections C and D: children</SectionTitle>
            <datalist id="enrol-levels">{levels.map((l) => <option key={l.id} value={l.name} />)}</datalist>
            {form.children.map((c, i) => (
              <div key={i} className="border border-ink/10 rounded-xl p-4 space-y-3 bg-ivory/40">
                <div className="font-semibold">Child {i + 1}{c.studentCode ? <span className="ml-2 text-xs font-normal text-ink/50">Student ID {c.studentCode}</span> : null}</div>
                {returning[i] && returning[i]!.studentCode !== c.studentCode && (
                  <div className="rounded-lg bg-teal/10 text-teal px-3 py-2 text-sm flex flex-wrap items-center gap-2" data-testid="returning-hint">
                    <span>Returning student: Student ID <strong>{returning[i]!.studentCode}</strong>{returning[i]!.lastTerm ? ` (last enrolled: ${returning[i]!.lastTerm})` : ''} will be kept when you save.</span>
                    {c.studentStatus !== 'Existing' && <button type="button" onClick={() => setChild(i, { studentStatus: 'Existing' })} className="focus-ring underline">Mark as Existing</button>}
                  </div>
                )}

                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                  <span className="text-ink/60">Enrolment at:</span>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={c.enrolDhammaSchool} onChange={(e) => setChild(i, { enrolDhammaSchool: e.target.checked })} /> Dhamma School</label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={c.enrolSinhalaSchool} onChange={(e) => setChild(i, { enrolSinhalaSchool: e.target.checked })} /> Sinhala School</label>
                  <span className="text-ink/60 ml-4">Student status:</span>
                  {['Existing', 'New'].map((v) => (
                    <label key={v} className="flex items-center gap-1"><input type="radio" checked={c.studentStatus === v} onChange={() => setChild(i, { studentStatus: v })} /> {v}</label>
                  ))}
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <input required placeholder="Given name(s)" value={c.givenNames} onChange={(e) => setChild(i, { givenNames: e.target.value })} className={input} />
                  <input required placeholder="Family name (surname)" value={c.familyName} onChange={(e) => setChild(i, { familyName: e.target.value })} className={input} />
                  <div>
                    <label className={smallLabel}>Date of birth</label>
                    <input type="date" value={c.dateOfBirth} onChange={(e) => setChild(i, { dateOfBirth: e.target.value })} className={input} />
                  </div>
                  <div>
                    <label className={smallLabel}>Gender</label>
                    <div className="flex gap-4 text-sm py-2">
                      {['Male', 'Female'].map((v) => (
                        <label key={v} className="flex items-center gap-1"><input type="radio" checked={c.gender === v} onChange={() => setChild(i, { gender: v })} /> {v}</label>
                      ))}
                    </div>
                  </div>
                  <input placeholder="Day school name" value={c.daySchoolName} onChange={(e) => setChild(i, { daySchoolName: e.target.value })} className={input} />
                  <input list="enrol-levels" placeholder="Year level" value={c.yearLevel} onChange={(e) => setChild(i, { yearLevel: e.target.value })} className={input} />
                  <div className={`${smallLabel} sm:col-span-2 mb-0`}>Child's home address, only if different to the parents' address</div>
                  <input placeholder="Child's home address (only if different to parents')" value={c.childAddress} onChange={(e) => setChild(i, { childAddress: e.target.value })} className={`${input} sm:col-span-2`} />
                  <input placeholder="Suburb" value={c.childSuburb} onChange={(e) => setChild(i, { childSuburb: e.target.value })} className={input} />
                  <input placeholder="Postcode" value={c.childPostcode} onChange={(e) => setChild(i, { childPostcode: e.target.value })} className={input} />
                  <select value={c.residentialStatus} onChange={(e) => setChild(i, { residentialStatus: e.target.value })} className={input}>
                    <option value="">Residential status…</option>
                    {RESIDENTIAL.map((r) => <option key={r}>{r}</option>)}
                  </select>
                  {c.residentialStatus === 'Other' && (
                    <input placeholder="Other: please specify" value={c.residentialStatusOther} onChange={(e) => setChild(i, { residentialStatusOther: e.target.value })} className={input} />
                  )}
                </div>

                {c.enrolSinhalaSchool && (
                  <div className="rounded-lg border border-ink/10 p-3 space-y-2 bg-white">
                    <div className="text-sm font-medium">For students attending Sinhala School</div>
                    <div className="text-xs text-ink/60">Currently enrolled at another Community Language School to learn Sinhala?</div>
                    <YesNo value={c.sinhalaCurrentlyEnrolledElsewhere} onChange={(v) => setChild(i, { sinhalaCurrentlyEnrolledElsewhere: v })} />
                    {c.sinhalaCurrentlyEnrolledElsewhere && (
                      <input placeholder="Which school?" value={c.sinhalaCurrentSchool} onChange={(e) => setChild(i, { sinhalaCurrentSchool: e.target.value })} className={input} />
                    )}
                    <div className="text-xs text-ink/60">Ever enrolled at another Community Language School to learn Sinhala?</div>
                    <YesNo value={c.sinhalaEverEnrolledElsewhere} onChange={(v) => setChild(i, { sinhalaEverEnrolledElsewhere: v })} />
                    {c.sinhalaEverEnrolledElsewhere && (
                      <input placeholder="Which school?" value={c.sinhalaPreviousSchool} onChange={(e) => setChild(i, { sinhalaPreviousSchool: e.target.value })} className={input} />
                    )}
                  </div>
                )}

                <div className="rounded-lg border border-ink/10 p-3 space-y-2 bg-white">
                  <div className="text-sm font-medium">Medical information</div>
                  <div className="text-xs text-ink/60">Any medical condition? e.g. asthma, epilepsy, allergies</div>
                  <YesNo value={c.hasMedicalCondition} onChange={(v) => setChild(i, { hasMedicalCondition: v })} />
                  {c.hasMedicalCondition && (
                    <>
                      <input placeholder="Condition" value={c.medicalCondition} onChange={(e) => setChild(i, { medicalCondition: e.target.value })} className={input} />
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.medicalPlanAttached} onChange={(e) => setChild(i, { medicalPlanAttached: e.target.checked })} /> Medical plan attached (e.g. asthma, anaphylactic)</label>
                      <textarea rows={3} placeholder="Medical plan details / notes (what to do, medicine, triggers)" value={c.medicalPlanNotes} onChange={(e) => setChild(i, { medicalPlanNotes: e.target.value })} className={input} />
                    </>
                  )}
                  <div className="text-xs text-ink/60">Currently on any medication?</div>
                  <YesNo value={c.onMedication} onChange={(v) => setChild(i, { onMedication: v })} />
                  {c.onMedication && (
                    <input placeholder="Please specify" value={c.medicationDetails} onChange={(e) => setChild(i, { medicationDetails: e.target.value })} className={input} />
                  )}
                </div>

                <div className="rounded-lg border border-ink/10 p-3 space-y-2 bg-white">
                  <div className="text-sm font-medium">Event consent</div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.consentEvents} onChange={(e) => setChild(i, { consentEvents: e.target.checked })} /> Consent to participate in events organised by the school</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.consentPhotos} onChange={(e) => setChild(i, { consentPhotos: e.target.checked })} /> Consent to use photographs in school media</label>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={smallLabel}>Dhamma School class (office use)</label>
                    <select value={c.dhammaSchoolClass} onChange={(e) => setChild(i, { dhammaSchoolClass: e.target.value })} className={input}>
                      <option value="">Not allocated</option>
                      {dhammaClasses.map((k) => <option key={k.id}>{k.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={smallLabel}>Sinhala School class (office use)</label>
                    <select value={c.sinhalaSchoolClass} onChange={(e) => setChild(i, { sinhalaSchoolClass: e.target.value })} className={input}>
                      <option value="">Not allocated</option>
                      {sinhalaClasses.map((k) => <option key={k.id}>{k.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            ))}

            <SectionTitle>Section E: privacy and parent / guardian agreement</SectionTitle>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={form.agreementAccepted} onChange={(e) => setField('agreementAccepted', e.target.checked)} />
              <span>The parent / guardian has signed the agreement (information is true and correct, terms accepted, privacy notice and first aid authority).</span>
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              <input placeholder="Name of parent / guardian" value={form.agreementName} onChange={(e) => setField('agreementName', e.target.value)} className={input} />
              <div>
                <label className={smallLabel}>Date signed</label>
                <input type="date" value={form.agreementDate} onChange={(e) => setField('agreementDate', e.target.value)} className={input} />
              </div>
            </div>

            <SectionTitle>Office use only</SectionTitle>
            <div className="grid sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className={smallLabel}>Enrolment done by (defaults to you)</label>
                <input placeholder={me?.fullName ? `Staff name (defaults to ${me.fullName})` : 'Staff name'} value={form.enrolledBy} onChange={(e) => setField('enrolledBy', e.target.value)} className={input} />
              </div>
              <div className="text-sm text-ink/60">Children enrolled: <strong>{form.children.length}</strong></div>
              <div>
                <label className="flex items-center gap-2 text-sm mb-1"><input type="checkbox" checked={form.membershipFeePaid} onChange={(e) => { setField('membershipFeePaid', e.target.checked); if (e.target.checked && !form.membershipFeePaidDate) setField('membershipFeePaidDate', new Date().toISOString().slice(0, 10)) }} /> Membership fee paid (due ${due.membership.toFixed(2)})</label>
                {form.membershipFeePaid && <input type="date" value={form.membershipFeePaidDate} onChange={(e) => setField('membershipFeePaidDate', e.target.value)} className={input} />}
              </div>
              <div>
                <label className="flex items-center gap-2 text-sm mb-1"><input type="checkbox" checked={form.activityFeePaid} onChange={(e) => { setField('activityFeePaid', e.target.checked); if (e.target.checked && !form.activityFeePaidDate) setField('activityFeePaidDate', new Date().toISOString().slice(0, 10)) }} /> {label} activity fee paid (due ${due.activity.toFixed(2)})</label>
                {form.activityFeePaid && <input type="date" value={form.activityFeePaidDate} onChange={(e) => setField('activityFeePaidDate', e.target.value)} className={input} />}
              </div>
            </div>
            <textarea placeholder="Comment" value={form.officeComment} onChange={(e) => setField('officeComment', e.target.value)} className={input} />

            {msg && <p className="text-sm text-teal">{msg}</p>}
            <div className="flex gap-3">
              <button disabled={saving} className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light disabled:opacity-50">
                {editingId ? 'Save changes' : 'Save enrolment'}
              </button>
              {(editingId || form.guardian1Name) && (
                <button type="button" onClick={resetForm} className="focus-ring px-4 py-2 rounded-lg border border-ink/15">{editingId ? 'Cancel edit' : 'Clear'}</button>
              )}
            </div>
          </form>
        </div>

        {/* ---------------- Saved forms ---------------- */}
        <div>
          <details className="mb-5 rounded-xl border border-ink/10 bg-white p-4" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !lifeInfo) loadLife('') }}>
            <summary className="cursor-pointer font-medium">Life members from the old database{lifeInfo ? ` (${lifeInfo.total} on file)` : ''}</summary>
            <p className="text-sm text-ink/60 mt-2">Families whose sign-in email is on this list get their Life member number automatically when they enrol. Staff can also use Look up life member on the form.</p>
            {isAdmin && (
              <div className="mt-3">
                <label className="text-sm block mb-1">Upload a CSV with the columns number, name, email, phone, address (only number is required)</label>
                <input type="file" accept=".csv,.txt,text/csv" disabled={lifeBusy} onChange={(e) => { importLife(e.target.files?.[0]); e.target.value = '' }} className="text-sm" />
                <p className="text-xs text-ink/50 mt-1">Uploading again updates existing numbers and never creates duplicates.</p>
              </div>
            )}
            {lifeMsg && <p className="text-sm text-teal mt-2">{lifeMsg}</p>}
            <input placeholder="Search life members by number, name or email" value={lifeSearch} onChange={(e) => { setLifeSearch(e.target.value); loadLife(e.target.value) }} className={`${input} mt-3`} />
            {lifeInfo && lifeInfo.rows.length > 0 && (
              <ul className="text-sm mt-2 divide-y divide-ink/10">
                {lifeInfo.rows.map((r) => <li key={r.id} className="py-1.5">{r.lifeMemberNumber} · {r.fullName || '(no name)'}{r.email ? ` · ${r.email}` : ''}</li>)}
              </ul>
            )}
          </details>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <h2 className="font-display text-xl font-semibold mr-auto">Enrolment forms</h2>
            <button onClick={() => download(`/api/enrolments/blank-form.pdf${filterTerm ? `?programTermId=${filterTerm}` : ''}`, 'enrolment-form-blank.pdf')}
              className="focus-ring text-sm px-3 py-1.5 rounded-full border border-ink/15 bg-white">Print blank form</button>
          <button onClick={() => download(`/api/enrolments/qr-poster.pdf?url=${encodeURIComponent(window.location.origin + '/enrol')}`, 'enrolment-qr-poster.pdf')} className="focus-ring px-3 py-1.5 rounded-full border border-ink/20 text-sm">Print QR poster</button>
            <button onClick={syncGroup} className="focus-ring text-sm px-3 py-1.5 rounded-full border border-ink/15 bg-white">Update notification group</button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 mb-3">
            <select value={filterTerm} onChange={(e) => setFilterTerm(e.target.value)} className={input}>
              <option value="">All program years</option>
              {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <input placeholder="Search family or child" value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
          </div>
          {listMsg && <p className="text-sm text-teal mb-3">{listMsg}</p>}
          <p className="text-xs text-ink/50 mb-2" data-testid="form-count">{list.length} form{list.length === 1 ? '' : 's'} shown{filterTerm ? '' : ', all years'}{search.trim() ? ', matching your search' : ''}. Forms entered by parents and by staff are in this list.</p>

          <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
            {list.map((r) => (
              <div key={r.id} className="p-4">
                <div className="flex justify-between gap-3">
                  <div>
                    <div className="font-medium">{r.guardian1Name}</div>
                    <div className="text-sm text-ink/60">{r.childNames} ({r.childCount})</div>
                    <div className="text-xs text-ink/50">{r.programTermName}{r.membershipNumber ? ` · Member No. ${r.membershipNumber}` : ''}{r.memberType ? ` · ${r.memberType}` : ''}{r.lifeMembershipNumber ? ` ${r.lifeMembershipNumber}` : ''}</div>
                    <div className="text-xs text-ink/50">{r.guardian1Email} {r.guardian1Phone && `· ${r.guardian1Phone}`}</div>
                  </div>
                  <div className="text-right text-xs shrink-0">
                    <div className="px-2 py-0.5 rounded-full bg-ink/10 inline-block">{r.status}</div>
                    <div className={r.membershipFeePaid ? 'text-teal mt-1' : 'text-ink/50 mt-1'}>Membership ${r.membershipFeeDue.toFixed(2)} {r.membershipFeePaid ? 'paid' : 'unpaid'}</div>
                    <div className={r.activityFeePaid ? 'text-teal' : 'text-ink/50'}>Activity ${r.activityFeeDue.toFixed(2)} {r.activityFeePaid ? 'paid' : 'unpaid'}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm mt-2">
                  <button onClick={() => edit(r.id)} className="focus-ring text-brand font-medium">Edit</button>
                  <button onClick={() => download(`/api/enrolments/${r.id}/pdf`, `enrolment-form-${r.id}.pdf`)} className="focus-ring text-brand font-medium">Print / PDF</button>
                  <button onClick={() => download(`/api/attendance/cards.pdf?programTermId=${r.programTermId}&enrolmentId=${r.id}`, `cards-${r.id}.pdf`)} className="focus-ring text-brand font-medium">Print barcode cards</button>
                  <button onClick={() => { setRenewFor(renewFor === r.id ? null : r.id); setRenewTerm(terms.find((t) => String(t.id) !== String(r.programTermId))?.id.toString() ?? ''); setEmailFor(null); setNotifyFor(null) }} className="focus-ring text-brand font-medium">Renew for another year</button>
                  <button onClick={() => { setEmailFor(emailFor === r.id ? null : r.id); setEmailTo(r.guardian1Email ?? ''); setNotifyFor(null) }} className="focus-ring text-brand font-medium">Email form</button>
                  <button onClick={() => { setNotifyFor(notifyFor === r.id ? null : r.id); setEmailFor(null) }} className="focus-ring text-brand font-medium">Notify</button>
                  {isAdmin && <button onClick={() => remove(r.id)} className="focus-ring text-red-700 font-medium">Delete</button>}
                </div>

                {renewFor === r.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="renew-panel">
                    <span className="text-sm text-ink/70">Copy this family and children, keeping the membership number and student IDs, into:</span>
                    <select value={renewTerm} onChange={(e) => setRenewTerm(e.target.value)} className={`${input} max-w-xs`}>
                      {terms.filter((t) => String(t.id) !== String(r.programTermId)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <button onClick={() => renew(r.id)} disabled={!renewTerm} className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium disabled:opacity-50">Renew</button>
                  </div>
                )}

                {emailFor === r.id && (
                  <div className="mt-3 flex gap-2">
                    <input type="email" placeholder="Send to email" value={emailTo} onChange={(e) => setEmailTo(e.target.value)} className={input} />
                    <button onClick={() => sendEmail(r.id)} className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium whitespace-nowrap">Send</button>
                  </div>
                )}

                {notifyFor === r.id && (
                  <div className="mt-3 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <select value={notifyForm.category} onChange={(e) => setNotifyForm({ ...notifyForm, category: e.target.value })} className={input}>
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                      <select value={notifyForm.channel} onChange={(e) => setNotifyForm({ ...notifyForm, channel: e.target.value })} className={input}>
                        {CHANNELS.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                    <input placeholder="Subject" value={notifyForm.subject} onChange={(e) => setNotifyForm({ ...notifyForm, subject: e.target.value })} className={input} />
                    <textarea placeholder="Message to the parents / guardians" rows={3} value={notifyForm.body} onChange={(e) => setNotifyForm({ ...notifyForm, body: e.target.value })} className={input} />
                    <button onClick={() => sendNotification(r.id)} className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium">Send notification</button>
                  </div>
                )}
              </div>
            ))}
            {list.length === 0 && <p className="p-4 text-ink/50 text-sm">No enrolment forms yet{termName(filterTerm) ? ` for ${termName(filterTerm)}` : ''}.</p>}
          </div>
        </div>
      </div>

      {/* ---------------- Master data: fees and classes ---------------- */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl shadow-sm p-6">
          <h2 className="font-display text-xl font-semibold mb-1">Enrolment fees</h2>
          <p className="text-sm text-ink/50 mb-4">For {termName(setupTermId) || 'the selected program year'}. Shown in the office-use box and used to work out what each family owes.</p>
          <form onSubmit={saveFees} className="space-y-3">
            <div>
              <label className={smallLabel}>Membership fee (once per family)</label>
              <input type="number" step="0.01" min="0" value={feeForm.membershipFee} onChange={(e) => setFeeForm({ ...feeForm, membershipFee: e.target.value })} className={input} />
            </div>
            <div>
              <label className={smallLabel}>Activity fee per child (one child)</label>
              <input type="number" step="0.01" min="0" value={feeForm.activityFeePerChild} onChange={(e) => setFeeForm({ ...feeForm, activityFeePerChild: e.target.value })} className={input} />
            </div>
            <div>
              <label className={smallLabel}>Activity fee family total for 2 or more children (optional)</label>
              <input type="number" step="0.01" min="0" placeholder="Leave blank to charge per child" value={feeForm.activityFeeMultiChildTotal} onChange={(e) => setFeeForm({ ...feeForm, activityFeeMultiChildTotal: e.target.value })} className={input} />
            </div>
            {setupMsg && <p className="text-sm text-teal">{setupMsg}</p>}
            <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Save fees</button>
          </form>
        </div>

        <div className="bg-white rounded-2xl shadow-sm p-6">
          <h2 className="font-display text-xl font-semibold mb-1">Classes</h2>
          <p className="text-sm text-ink/50 mb-4">The classes you can allocate children to.</p>
          <form onSubmit={addClass} className="grid sm:grid-cols-4 gap-2 mb-4">
            <input required placeholder="Class name" value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} className={`${input} sm:col-span-2`} />
            <select value={classForm.schoolType} onChange={(e) => setClassForm({ ...classForm, schoolType: e.target.value })} className={input}>
              <option value="Dhamma">Dhamma School</option>
              <option value="Sinhala">Sinhala School</option>
            </select>
            <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Add</button>
          </form>
          <div className="divide-y divide-ink/10 border border-ink/10 rounded-xl">
            {classes.map((k) => (
              <div key={k.id} className="p-3 flex justify-between text-sm">
                <span>{k.name} <span className="text-ink/50">· {k.schoolType} School</span></span>
                <button onClick={() => removeClass(k.id)} className="focus-ring text-red-700">Remove</button>
              </div>
            ))}
            {classes.length === 0 && <p className="p-3 text-sm text-ink/50">No classes yet.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
