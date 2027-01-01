import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { PageHero } from '../components/PageHero'

interface Donation {
  id: number
  amount: number
  currency: string
  status: string
  createdAtUtc: string
  fundName: string
  receiptUrl: string | null
}

interface ProfileResponse {
  firstName: string
  lastName: string
  email: string
  phone: string
  household: {
    householdName: string
    members: { id: number; firstName: string; lastName: string; roleInHousehold: string }[]
    programParticipants: { id: number; firstName: string; lastName: string; programGroup: string }[]
  }
}

interface RegistrationBatch {
  id: number
  programTermName: string
  totalAmount: number
  status: string
  createdAtUtc: string
  children: { firstName: string; lastName: string; feeCharged: number }[]
}

export function MemberDashboard() {
  const { user, isStaff } = useAuth()
  const { settings } = useOrgSettings()
  const [profile, setProfile] = useState<ProfileResponse | null>(null)
  const [donations, setDonations] = useState<Donation[]>([])
  const [registrations, setRegistrations] = useState<RegistrationBatch[]>([])
  const [forms, setForms] = useState<{ id: number; programTermName?: string; status: string; membershipNumber?: string; children: { givenNames: string; familyName: string }[] }[]>([])
  const [notLinked, setNotLinked] = useState(false)
  const [duties, setDuties] = useState<{ id: number; sessionDate: string; status: string; notes: string | null }[]>([])

  useEffect(() => {
    api.get('/api/members/me').then((res) => setProfile(res.data)).catch(() => setNotLinked(true))
    api.get<Donation[]>('/api/members/me/donations').then((res) => setDonations(res.data))
    if (settings.programsEnabled) {
      api.get('/api/my-enrolments').then((res) => setForms(res.data)).catch(() => {})
      api.get('/api/refreshments/mine').then((res) => setDuties(res.data)).catch(() => {})
    }
  }, [settings.programsEnabled])

  const totalGiven = donations.filter((d) => d.status === 'Succeeded').reduce((sum, d) => sum + d.amount, 0)

  return (
    <>
    <PageHero compact eyebrow="My Portal" title={`Welcome, ${user?.fullName ?? ''}`} intro="Your giving history and household details." />
    <div className="max-w-4xl mx-auto px-4 py-10">

      {notLinked && (
        <div className="bg-accent/20 border border-accent rounded-xl p-4 mb-8 text-sm">
          <p className="font-medium">You can enrol your children below.</p>
          <p className="text-ink/60 mt-1">Temple members: to see your giving history here, ask the office to link your login to your household record.</p>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4 mb-10">
        <div className="bg-white rounded-2xl shadow-sm p-6">
          <div className="text-sm text-ink/50">Total given</div>
          <div className="text-3xl font-display font-semibold text-brand">${totalGiven.toFixed(2)}</div>
        </div>
        {profile && (
          <div className="bg-white rounded-2xl shadow-sm p-6 md:col-span-2">
            <div className="text-sm text-ink/50 mb-1">Household</div>
            <div className="font-semibold">{profile.household.householdName}</div>
            <div className="text-sm text-ink/60 mt-1">
              {profile.household.members.length} adult member(s)
              {settings.programsEnabled && ` · ${profile.household.programParticipants.length} enrolled in ${settings.programsLabel.toLowerCase()}`}
            </div>
          </div>
        )}
      </div>

      {settings.programsEnabled && profile && profile.household.programParticipants.length > 0 && (
        <div className="mb-10">
          <h2 className="text-xl font-display font-semibold mb-3">{settings.programsLabel} enrollment</h2>
          <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
            {profile.household.programParticipants.map((s) => (
              <div key={s.id} className="p-4 flex justify-between">
                <span>{s.firstName} {s.lastName}</span>
                <span className="text-ink/60 text-sm">{s.programGroup}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {settings.programsEnabled && (
        <div className="mb-10">
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-xl font-display font-semibold">{settings.programsLabel} registrations</h2>
            <span className="flex gap-4">
              <a href="/enrol" className="focus-ring text-sm text-brand font-medium">Enrol my children →</a>
            </span>
          </div>
          {isStaff && <p className="text-sm text-ink/70 bg-sand rounded-xl px-4 py-3 mb-3">Office staff: this page shows only your own forms. To see every family&rsquo;s form, collect fees and assign classes, open the <a href="/admin" className="underline font-medium">Admin console</a> and choose Enrolment Forms.</p>}
          <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
            {forms.map((f) => (
              <a key={`f${f.id}`} href="/enrol" className="block p-4 focus-ring">
                <div className="flex justify-between">
                  <span className="font-medium">{f.programTermName ?? 'Enrolment form'}{f.membershipNumber ? ` · Member No. ${f.membershipNumber}` : ''}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full h-fit bg-ink/10 text-ink/60">{f.status}</span>
                </div>
                <div className="text-sm text-ink/60 mt-1">{f.children.length ? f.children.map((c) => `${c.givenNames} ${c.familyName}`).join(', ') : 'Adult registration, no children'} · open to see fees and details</div>
              </a>
            ))}
            {forms.length === 0 && <p className="p-4 text-ink/50 text-sm">No enrolment forms yet. Use Enrol my children to start one.</p>}
          </div>
        </div>
      )}

      {duties.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm p-6 mb-10" data-testid="my-duties">
          <h2 className="text-xl font-display font-semibold mb-1">Your refreshment duty</h2>
          <p className="text-sm text-ink/60 mb-3">Your family is on the {settings.programsLabel} break-time refreshment roster on:</p>
          <ul className="space-y-1">
            {duties.map((d) => (
              <li key={d.id} className="flex flex-wrap gap-x-3">
                <span className="font-medium">{new Date(d.sessionDate.slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
                <span className="text-ink/50 text-sm">{d.status}{d.notes ? ` · ${d.notes}` : ''}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink/50 mt-3">Can't make a date? Please tell the office so another family can swap with you.</p>
        </div>
      )}

      <div>
        <h2 className="text-xl font-display font-semibold mb-3">Donation history</h2>
        <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
          {donations.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap justify-between gap-2">
              <div>
                <div className="font-medium">{d.fundName}</div>
                <div className="text-sm text-ink/50">{new Date(d.createdAtUtc).toLocaleDateString()}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">${d.amount.toFixed(2)}</div>
                <div className={`text-xs ${d.status === 'Succeeded' ? 'text-teal' : 'text-ink/50'}`}>{d.status}</div>
              </div>
            </div>
          ))}
          {donations.length === 0 && <p className="p-4 text-ink/50 text-sm">No donations yet.</p>}
        </div>
      </div>
    </div>
    </>
  )
}
