import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { api } from '../api/client'
import { useOrgSettings, OrgSettings } from '../context/OrgSettingsContext'
import { useAuth } from '../context/AuthContext'
import { ContactsTab } from './admin/ContactsTab'
import { InvoicesTab } from './admin/InvoicesTab'
import { FinanceTab } from './admin/FinanceTab'
import { MeetingsTab } from './admin/MeetingsTab'
import { NotificationsTab } from './admin/NotificationsTab'
import { UsersTab } from './admin/UsersTab'
import { ProgramTermsTab } from './admin/ProgramTermsTab'
import { AttendanceTab } from './admin/AttendanceTab'
import { RosterTab } from './admin/RosterTab'
import { EventsTab } from './admin/EventsTab'
import { NewsTab } from './admin/NewsTab'
import { ReportsTab } from './admin/ReportsTab'
import { ProgramRegistrationsTab } from './admin/ProgramRegistrationsTab'
import { EnrolmentsTab } from './admin/EnrolmentsTab'
import { PageHero } from '../components/PageHero'

interface DashboardSummary {
  totalRaisedAllTime: number
  totalRaisedThisMonth: number
  activeMembers: number
  totalHouseholds: number
  upcomingEvents: number
  activeProjects: number
  topFunds: { id: number; name: string; raisedAmount: number; goalAmount: number | null }[]
}

interface DonationRow {
  id: number
  amount: number
  status: string
  createdAtUtc: string
  fundName: string
  donorName: string
}

interface Fund {
  id: number
  name: string
  raisedAmount: number
  goalAmount: number | null
  projectId: number | null
  projectName: string | null
}

interface ProjectRow {
  id: number
  name: string
  description: string
  status: string
  budget: number | null
  raisedAmount: number
  startDate: string | null
  targetCompletionDate: string | null
  managerName: string | null
  fundCount: number
  funds: Fund[]
}

type Tab = 'overview' | 'projects' | 'funds' | 'members' | 'ledger' | 'settings'
  | 'contacts' | 'invoices' | 'finance' | 'meetings' | 'notifications' | 'users'
  | 'programTerms' | 'programRegistrations' | 'enrolments' | 'attendance' | 'roster' | 'events' | 'news' | 'reports'

const PROJECT_STATUSES = ['Planned', 'InProgress', 'OnHold', 'Completed', 'Cancelled']
const ORG_TYPES = ['Temple', 'Church', 'Mosque', 'Synagogue', 'Ngo', 'CommunityCenter', 'Other']

export function AdminDashboard() {
  const { settings, refresh: refreshOrgSettings } = useOrgSettings()
  const { isAdmin, isTreasurer, isSecretary, isProgramCoordinator } = useAuth()
  const [signups, setSignups] = useState<{ id: string; email: string; fullName: string; phoneNumber: string | null; createdAtUtc: string; memberId: number | null; householdName: string | null; enrolmentCount: number }[]>([])
  const [signupMsg, setSignupMsg] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [donations, setDonations] = useState<DonationRow[]>([])
  const [households, setHouseholds] = useState<any[]>([])
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [allFunds, setAllFunds] = useState<Fund[]>([])
  const [newFund, setNewFund] = useState({ name: '', description: '', category: 'General', goalAmount: '', allowNonMemberDonations: true, projectId: '' })
  const [fundMsg, setFundMsg] = useState<string | null>(null)
  const [newProject, setNewProject] = useState({ name: '', description: '', status: 'Planned', budget: '', startDate: '', targetCompletionDate: '', managerName: '', managerContact: '' })
  const [projectMsg, setProjectMsg] = useState<string | null>(null)
  const [orgForm, setOrgForm] = useState<OrgSettings & { receiptFooterText: string }>({ ...settings, type: settings.type, receiptFooterText: '' })
  const [orgMsg, setOrgMsg] = useState<string | null>(null)

  useEffect(() => { setOrgForm((prev) => ({ ...prev, ...settings })) }, [settings])

  useEffect(() => {
    api.get('/api/admin/dashboard').then((res) => setSummary(res.data))
    api.get('/api/projects?activeOnly=false').then((res) => setProjects(res.data))
  }, [])

  useEffect(() => {
    if (tab === 'ledger') api.get('/api/admin/donations').then((res) => setDonations(res.data))
    if (tab === 'members') { api.get('/api/members/households').then((res) => setHouseholds(res.data)); api.get('/api/admin/signups').then((res) => setSignups(res.data)).catch(() => setSignupMsg('Could not load the list of registered logins.')) }
    if (tab === 'projects' || tab === 'funds') api.get('/api/projects?activeOnly=false').then((res) => setProjects(res.data))
    if (tab === 'funds') api.get('/api/funds').then((res) => setAllFunds(res.data))
  }, [tab])

  async function createProject(e: React.FormEvent) {
    e.preventDefault()
    setProjectMsg(null)
    try {
      await api.post('/api/projects', {
        name: newProject.name,
        description: newProject.description,
        status: newProject.status,
        budget: newProject.budget ? Number(newProject.budget) : null,
        startDate: newProject.startDate || null,
        targetCompletionDate: newProject.targetCompletionDate || null,
        managerName: newProject.managerName || null,
        managerContact: newProject.managerContact || null,
      })
      setProjectMsg('Project created.')
      setNewProject({ name: '', description: '', status: 'Planned', budget: '', startDate: '', targetCompletionDate: '', managerName: '', managerContact: '' })
      const res = await api.get('/api/projects?activeOnly=false')
      setProjects(res.data)
    } catch {
      setProjectMsg('Could not create project.')
    }
  }

  async function updateProjectStatus(id: number, status: string) {
    await api.patch(`/api/projects/${id}/status`, { status, completedDate: null })
    const res = await api.get('/api/projects?activeOnly=false')
    setProjects(res.data)
  }

  async function createFund(e: React.FormEvent) {
    e.preventDefault()
    setFundMsg(null)
    try {
      await api.post('/api/funds', {
        name: newFund.name,
        description: newFund.description,
        category: newFund.category,
        goalAmount: newFund.goalAmount ? Number(newFund.goalAmount) : null,
        allowNonMemberDonations: newFund.allowNonMemberDonations,
        endDateUtc: null,
        projectId: newFund.projectId ? Number(newFund.projectId) : null,
      })
      setFundMsg('Fund created.')
      setNewFund({ name: '', description: '', category: 'General', goalAmount: '', allowNonMemberDonations: true, projectId: '' })
      const res = await api.get('/api/admin/dashboard')
      setSummary(res.data)
    } catch {
      setFundMsg('Could not create fund.')
    }
  }

  async function saveOrgSettings(e: React.FormEvent) {
    e.preventDefault()
    setOrgMsg(null)
    try {
      await api.put('/api/settings', {
        name: orgForm.name,
        shortName: orgForm.shortName,
        type: orgForm.type,
        tagline: orgForm.tagline,
        contactEmail: orgForm.contactEmail,
        contactPhone: orgForm.contactPhone,
        address: orgForm.address,
        logoUrl: orgForm.logoUrl || null,
        currency: orgForm.currency,
        programsLabel: orgForm.programsLabel,
        programsEnabled: orgForm.programsEnabled,
        receiptFooterText: orgForm.receiptFooterText,
      })
      await refreshOrgSettings()
      setOrgMsg('Organization settings saved.')
    } catch {
      setOrgMsg('Could not save settings.')
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'projects', label: 'Projects' },
    { id: 'funds', label: 'Funds' },
    ...(isAdmin ? [{ id: 'members' as Tab, label: 'Members & Households' }, { id: 'ledger' as Tab, label: 'Donation Ledger' }] : []),
    ...(isTreasurer ? [{ id: 'invoices' as Tab, label: 'Invoices' }] : []),
    ...(isTreasurer ? [{ id: 'finance' as Tab, label: 'Finance' }] : []),
    { id: 'contacts', label: 'Contacts' },
    ...(isSecretary ? [{ id: 'meetings' as Tab, label: 'Meetings' }] : []),
    ...(isSecretary ? [{ id: 'notifications' as Tab, label: 'Notifications' }] : []),
    ...(isProgramCoordinator && settings.programsEnabled ? [{ id: 'programTerms' as Tab, label: `${settings.programsLabel} Setup` }] : []),
    ...(isProgramCoordinator && settings.programsEnabled ? [{ id: 'programRegistrations' as Tab, label: `${settings.programsLabel} Registrations` }] : []),
    ...(isProgramCoordinator && settings.programsEnabled ? [{ id: 'enrolments' as Tab, label: `${settings.programsLabel} Enrolment Forms` }] : []),
    ...((isProgramCoordinator || isSecretary) && settings.programsEnabled ? [{ id: 'attendance' as Tab, label: 'Attendance' }] : []),
    ...((isProgramCoordinator || isSecretary) && settings.programsEnabled ? [{ id: 'roster' as Tab, label: 'Refreshment Roster' }] : []),
    ...(isSecretary ? [{ id: 'events' as Tab, label: 'Events' }] : []),
    ...(isSecretary ? [{ id: 'news' as Tab, label: 'News & Notices' }] : []),
    ...(isTreasurer || isProgramCoordinator ? [{ id: 'reports' as Tab, label: 'Reports' }] : []),
    ...(isAdmin ? [{ id: 'users' as Tab, label: 'Users & Roles' }] : []),
    ...(isAdmin ? [{ id: 'settings' as Tab, label: 'Organization Settings' }] : []),
  ]

  return (
    <>
    <PageHero compact eyebrow="Staff" title="Admin console" />
    <div className="max-w-6xl mx-auto px-4 py-8">

      <div className="flex gap-2 mb-8 border-b border-ink/10 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`focus-ring px-4 py-2 whitespace-nowrap font-medium border-b-2 -mb-px ${tab === t.id ? 'border-brand text-brand' : 'border-transparent text-ink/50 hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && summary && (
        <div className="space-y-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <StatCard label="Total raised" value={`$${summary.totalRaisedAllTime.toFixed(0)}`} />
            <StatCard label="Raised this month" value={`$${summary.totalRaisedThisMonth.toFixed(0)}`} />
            <StatCard label="Active members" value={summary.activeMembers} />
            <StatCard label="Households" value={summary.totalHouseholds} />
            <StatCard label="Active projects" value={summary.activeProjects} />
          </div>
          <div className="bg-white rounded-2xl shadow-sm p-6">
            <h2 className="font-display text-xl font-semibold mb-4">Top funds by amount raised</h2>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={summary.topFunds}>
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="raisedAmount" fill="#F5B81C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === 'funds' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <h2 className="font-display text-xl font-semibold mb-4">Create a fund</h2>
            <form onSubmit={createFund} className="space-y-3">
              <input required placeholder="Fund name" value={newFund.name} onChange={(e) => setNewFund({ ...newFund, name: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <textarea placeholder="Description" value={newFund.description} onChange={(e) => setNewFund({ ...newFund, description: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <select value={newFund.category} onChange={(e) => setNewFund({ ...newFund, category: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                <option>General</option>
                <option>Programs</option>
                <option>Event</option>
                <option>Building</option>
                <option>Outreach</option>
              </select>
              <input type="number" placeholder="Goal amount (optional)" value={newFund.goalAmount} onChange={(e) => setNewFund({ ...newFund, goalAmount: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <div>
                <label className="block text-sm font-medium mb-1">Managed under project (optional)</label>
                <select value={newFund.projectId} onChange={(e) => setNewFund({ ...newFund, projectId: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                  <option value="">No project (standalone fund)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={newFund.allowNonMemberDonations} onChange={(e) => setNewFund({ ...newFund, allowNonMemberDonations: e.target.checked })} />
                Allow non-member (guest) donations
              </label>
              {fundMsg && <p className="text-sm text-teal">{fundMsg}</p>}
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Create fund</button>
            </form>
          </div>

          <div>
            <h2 className="font-display text-xl font-semibold mb-4">All active funds</h2>
            <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
              {allFunds.map((f) => (
                <div key={f.id} className="p-4">
                  <div className="flex justify-between">
                    <span className="font-medium">{f.name}</span>
                    <span className="font-semibold">${f.raisedAmount.toFixed(0)}{f.goalAmount ? ` / $${f.goalAmount.toFixed(0)}` : ''}</span>
                  </div>
                  <div className="text-xs text-ink/50 mt-1">
                    {f.projectName ? `Part of project: ${f.projectName}` : 'Standalone fund'}
                  </div>
                </div>
              ))}
              {allFunds.length === 0 && <p className="p-4 text-ink/50 text-sm">No funds yet.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'projects' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <h2 className="font-display text-xl font-semibold mb-4">Create a project</h2>
            <form onSubmit={createProject} className="space-y-3">
              <input required placeholder="Project name (e.g. Roof Renovation 2026)" value={newProject.name} onChange={(e) => setNewProject({ ...newProject, name: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <textarea placeholder="Description" value={newProject.description} onChange={(e) => setNewProject({ ...newProject, description: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <select value={newProject.status} onChange={(e) => setNewProject({ ...newProject, status: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                {PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
              <input type="number" placeholder="Budget (optional)" value={newProject.budget} onChange={(e) => setNewProject({ ...newProject, budget: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-ink/50 mb-1">Start date</label>
                  <input type="date" value={newProject.startDate} onChange={(e) => setNewProject({ ...newProject, startDate: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                </div>
                <div>
                  <label className="block text-xs text-ink/50 mb-1">Target completion</label>
                  <input type="date" value={newProject.targetCompletionDate} onChange={(e) => setNewProject({ ...newProject, targetCompletionDate: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                </div>
              </div>
              <input placeholder="Project manager / committee lead" value={newProject.managerName} onChange={(e) => setNewProject({ ...newProject, managerName: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <input placeholder="Manager contact (email/phone)" value={newProject.managerContact} onChange={(e) => setNewProject({ ...newProject, managerContact: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              {projectMsg && <p className="text-sm text-teal">{projectMsg}</p>}
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Create project</button>
            </form>
          </div>

          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold">Projects</h2>
            {projects.map((p) => (
              <div key={p.id} className="bg-white rounded-2xl shadow-sm p-5">
                <div className="flex flex-wrap justify-between gap-2 items-start">
                  <div>
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-sm text-ink/60">{p.description}</div>
                    {p.managerName && <div className="text-xs text-ink/50 mt-1">Led by {p.managerName}</div>}
                  </div>
                  <select
                    value={p.status}
                    onChange={(e) => updateProjectStatus(p.id, e.target.value)}
                    className="focus-ring text-xs px-2 py-1 rounded-full border border-ink/15 bg-ivory"
                  >
                    {PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>

                <div className="mt-3">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-ink/60">Raised across {p.fundCount} fund(s)</span>
                    <span className="font-semibold">${p.raisedAmount.toFixed(0)}{p.budget ? ` / $${p.budget.toFixed(0)}` : ''}</span>
                  </div>
                  {p.budget && (
                    <div className="h-1.5 bg-ink/10 rounded-full overflow-hidden">
                      <div className="h-full bg-accent" style={{ width: `${Math.min(100, (p.raisedAmount / p.budget) * 100)}%` }} />
                    </div>
                  )}
                </div>

                {p.funds.length > 0 && (
                  <ul className="mt-3 text-sm text-ink/70 space-y-1">
                    {p.funds.map((f) => (
                      <li key={f.id} className="flex justify-between">
                        <span>· {f.name}</span>
                        <span>${f.raisedAmount.toFixed(0)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {projects.length === 0 && <p className="text-ink/50 text-sm">No projects yet — create one to start grouping funds under it.</p>}
          </div>
        </div>
      )}

      {tab === 'members' && (
        <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
          {households.map((h) => (
            <div key={h.id} className="p-4 flex flex-wrap justify-between gap-2">
              <div>
                <div className="font-medium">{h.householdName}</div>
                <div className="text-sm text-ink/50">{h.city}</div>
              </div>
              <div className="text-sm text-ink/60 text-right">
                {h.memberCount} member(s){settings.programsEnabled ? ` · ${h.participantCount} in ${settings.programsLabel.toLowerCase()}` : ''}
                <div className="text-xs">{h.status}</div>
              </div>
            </div>
          ))}
          {households.length === 0 && <p className="p-4 text-ink/50 text-sm">No households yet. A household is created automatically when a family submits an enrolment form, or you can create one below for a login that has none.</p>}
        </div>
      )}
      {tab === 'members' && (
        <div className="mt-8">
          <h2 className="text-xl font-display font-semibold mb-1">Registered logins</h2>
          <p className="text-sm text-ink/60 mb-3">Everyone who has created a login, including people who have not enrolled anyone. Use Create household to give a login a household record.</p>
          {signupMsg && <p className="text-sm text-teal mb-2">{signupMsg}</p>}
          <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
            {signups.map((s) => (
              <div key={s.id} className="p-4 flex flex-wrap justify-between gap-2 items-center">
                <div>
                  <div className="font-medium">{s.fullName}</div>
                  <div className="text-sm text-ink/50">{s.email}{s.phoneNumber ? ` · ${s.phoneNumber}` : ''} · joined {new Date(s.createdAtUtc).toLocaleDateString('en-AU')}</div>
                </div>
                <div className="text-sm text-ink/60 text-right">
                  {s.householdName ? s.householdName : 'No household yet'} · {s.enrolmentCount} enrolment form(s)
                  {!s.memberId && (
                    <button className="focus-ring ml-3 text-brand font-medium" onClick={async () => {
                      try { await api.post(`/api/admin/signups/${s.id}/household`); setSignupMsg(`Household created for ${s.fullName}.`); api.get('/api/admin/signups').then((r) => setSignups(r.data)); api.get('/api/members/households').then((r) => setHouseholds(r.data)) }
                      catch { setSignupMsg('Could not create the household.') }
                    }}>Create household</button>
                  )}
                </div>
              </div>
            ))}
            {signups.length === 0 && <p className="p-4 text-ink/50 text-sm">No logins yet.</p>}
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
          {donations.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap justify-between gap-2 text-sm">
              <div>
                <div className="font-medium">{d.donorName} → {d.fundName}</div>
                <div className="text-ink/50">{new Date(d.createdAtUtc).toLocaleString()}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">${d.amount.toFixed(2)}</div>
                <div className={d.status === 'Succeeded' ? 'text-teal' : 'text-ink/50'}>{d.status}</div>
              </div>
            </div>
          ))}
          {donations.length === 0 && <p className="p-4 text-ink/50 text-sm">No donations recorded yet.</p>}
        </div>
      )}

      {tab === 'contacts' && <ContactsTab />}
      {tab === 'invoices' && isTreasurer && <InvoicesTab />}
      {tab === 'finance' && isTreasurer && <FinanceTab />}
      {tab === 'meetings' && isSecretary && <MeetingsTab />}
      {tab === 'notifications' && isSecretary && <NotificationsTab />}
      {tab === 'programTerms' && isProgramCoordinator && <ProgramTermsTab />}
      {tab === 'programRegistrations' && isProgramCoordinator && <ProgramRegistrationsTab />}
      {tab === 'enrolments' && isProgramCoordinator && <EnrolmentsTab />}
      {tab === 'attendance' && (isProgramCoordinator || isSecretary) && <AttendanceTab />}
      {tab === 'roster' && (isProgramCoordinator || isSecretary) && <RosterTab />}
      {tab === 'events' && isSecretary && <EventsTab />}
      {tab === 'news' && isSecretary && <NewsTab />}
      {tab === 'reports' && (isTreasurer || isProgramCoordinator) && <ReportsTab />}
      {tab === 'users' && isAdmin && <UsersTab />}

      {tab === 'settings' && (
        <div className="max-w-2xl bg-white rounded-2xl shadow-sm p-6">
          <h2 className="font-display text-xl font-semibold mb-1">Organization profile</h2>
          <p className="text-sm text-ink/50 mb-4">
            This drives the name, type, and wording shown across the whole site — no code changes needed.
          </p>
          <form onSubmit={saveOrgSettings} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Organization name</label>
                <input required value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                <p className="text-xs text-ink/50 mt-1">Full name: used on receipts, emails, reports and the footer.</p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Short name (website header)</label>
                <input value={orgForm.shortName} onChange={(e) => setOrgForm({ ...orgForm, shortName: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Organization type</label>
                <select value={orgForm.type} onChange={(e) => setOrgForm({ ...orgForm, type: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                  {ORG_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Tagline (optional)</label>
              <input placeholder="e.g. A place of worship and community for everyone" value={orgForm.tagline} onChange={(e) => setOrgForm({ ...orgForm, tagline: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Contact email</label>
                <input type="email" value={orgForm.contactEmail} onChange={(e) => setOrgForm({ ...orgForm, contactEmail: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Contact phone</label>
                <input value={orgForm.contactPhone} onChange={(e) => setOrgForm({ ...orgForm, contactPhone: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Address</label>
              <input value={orgForm.address} onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Logo URL (optional)</label>
              <input placeholder="https://…" value={orgForm.logoUrl ?? ''} onChange={(e) => setOrgForm({ ...orgForm, logoUrl: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Currency code</label>
                <input value={orgForm.currency} onChange={(e) => setOrgForm({ ...orgForm, currency: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Label for enrollment programs</label>
                <input placeholder="e.g. Sunday School, Youth Program, Job Training" value={orgForm.programsLabel} onChange={(e) => setOrgForm({ ...orgForm, programsLabel: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={orgForm.programsEnabled} onChange={(e) => setOrgForm({ ...orgForm, programsEnabled: e.target.checked })} />
              This organization runs an enrollment-based program (show it in the portal)
            </label>

            <div>
              <label className="block text-sm font-medium mb-1">Receipt footer text (optional)</label>
              <textarea placeholder="e.g. Tax ID / registration number, thank-you note" value={orgForm.receiptFooterText} onChange={(e) => setOrgForm({ ...orgForm, receiptFooterText: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>

            {orgMsg && <p className="text-sm text-teal">{orgMsg}</p>}
            <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Save organization settings</button>
          </form>
        </div>
      )}
    </div>
    </>
  )
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm p-6">
      <div className="text-sm text-ink/50">{label}</div>
      <div className="text-2xl font-display font-semibold text-brand">{value}</div>
    </div>
  )
}
