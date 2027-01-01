import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useOrgSettings } from '../../context/OrgSettingsContext'

interface Term {
  id: number
  name: string
  startDate: string
  endDate: string
  feePerChild: number
  isOpenForRegistration: boolean
  registeredChildCount: number
}

interface Tier {
  id: number
  childPosition: number
  discountPercent: number
}

interface Level {
  id: number
  name: string
  sortOrder: number
}

export function ProgramTermsTab() {
  const { settings } = useOrgSettings()
  const [terms, setTerms] = useState<Term[]>([])
  const [tiers, setTiers] = useState<Tier[]>([])
  const [levels, setLevels] = useState<Level[]>([])
  const [termForm, setTermForm] = useState({ name: '', startDate: '', endDate: '', feePerChild: '' })
  const [termMsg, setTermMsg] = useState<string | null>(null)
  const [tierForm, setTierForm] = useState({ childPosition: '2', discountPercent: '' })
  const [tierMsg, setTierMsg] = useState<string | null>(null)
  const [levelForm, setLevelForm] = useState({ name: '', sortOrder: '' })
  const [levelMsg, setLevelMsg] = useState<string | null>(null)

  function loadTerms() { api.get<Term[]>('/api/program-terms').then((res) => setTerms(res.data)) }
  function loadTiers() { api.get<Tier[]>('/api/program-terms/discount-tiers').then((res) => setTiers(res.data)) }
  function loadLevels() { api.get<Level[]>('/api/program-terms/levels').then((res) => setLevels(res.data)) }
  useEffect(() => { loadTerms(); loadTiers(); loadLevels() }, [])

  async function saveLevel(e: React.FormEvent) {
    e.preventDefault()
    setLevelMsg(null)
    try {
      await api.post('/api/program-terms/levels', { name: levelForm.name, sortOrder: Number(levelForm.sortOrder || levels.length) })
      setLevelForm({ name: '', sortOrder: '' })
      setLevelMsg('Level added.')
      loadLevels()
    } catch { setLevelMsg('Could not add level.') }
  }

  async function removeLevel(id: number) {
    await api.delete(`/api/program-terms/levels/${id}`)
    loadLevels()
  }

  async function createTerm(e: React.FormEvent) {
    e.preventDefault()
    setTermMsg(null)
    try {
      await api.post('/api/program-terms', {
        name: termForm.name,
        startDate: termForm.startDate,
        endDate: termForm.endDate,
        feePerChild: Number(termForm.feePerChild),
      })
      setTermForm({ name: '', startDate: '', endDate: '', feePerChild: '' })
      setTermMsg('Program term created.')
      loadTerms()
    } catch { setTermMsg('Could not create term.') }
  }

  async function toggleOpen(id: number) {
    await api.post(`/api/program-terms/${id}/toggle-open`)
    loadTerms()
  }

  async function saveTier(e: React.FormEvent) {
    e.preventDefault()
    setTierMsg(null)
    try {
      await api.post('/api/program-terms/discount-tiers', {
        childPosition: Number(tierForm.childPosition),
        discountPercent: Number(tierForm.discountPercent),
      })
      setTierForm({ childPosition: '2', discountPercent: '' })
      setTierMsg('Saved.')
      loadTiers()
    } catch { setTierMsg('Could not save discount tier.') }
  }

  async function deleteTier(id: number) {
    await api.delete(`/api/program-terms/discount-tiers/${id}`)
    loadTiers()
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-xl font-semibold mb-1">{settings.programsLabel} — Program Years</h2>
        <p className="text-sm text-ink/50 mb-4">Open one program year at a time for online registration. Closing a year stops new sign-ups without deleting past registrations.</p>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <h3 className="font-semibold mb-3">Create a program year</h3>
            <form onSubmit={createTerm} className="space-y-3">
              <input required placeholder="e.g. 2027 Program Year" value={termForm.name} onChange={(e) => setTermForm({ ...termForm, name: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-ink/50 mb-1">Start date</label>
                  <input required type="date" value={termForm.startDate} onChange={(e) => setTermForm({ ...termForm, startDate: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                </div>
                <div>
                  <label className="block text-xs text-ink/50 mb-1">End date</label>
                  <input required type="date" value={termForm.endDate} onChange={(e) => setTermForm({ ...termForm, endDate: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                </div>
              </div>
              <input required type="number" step="0.01" placeholder="Fee per child ($)" value={termForm.feePerChild} onChange={(e) => setTermForm({ ...termForm, feePerChild: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              {termMsg && <p className="text-sm text-teal">{termMsg}</p>}
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Create program year</button>
            </form>
          </div>

          <div>
            <h3 className="font-semibold mb-3">Program years</h3>
            <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
              {terms.map((t) => (
                <div key={t.id} className="p-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-medium">{t.name}</div>
                      <div className="text-xs text-ink/50">${t.feePerChild.toFixed(2)}/child · {t.registeredChildCount} registered</div>
                    </div>
                    <button onClick={() => toggleOpen(t.id)} className={`focus-ring text-xs px-3 py-1.5 rounded-full ${t.isOpenForRegistration ? 'bg-teal/20 text-teal' : 'bg-ink/10 text-ink/50'}`}>
                      {t.isOpenForRegistration ? 'Open' : 'Closed'}
                    </button>
                  </div>
                </div>
              ))}
              {terms.length === 0 && <p className="p-4 text-ink/50 text-sm">No program years yet.</p>}
            </div>
          </div>
        </div>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-1">{settings.programsLabel} — Levels</h2>
        <p className="text-sm text-ink/50 mb-4">
          Seeded with Prep through Year 12 by default — rename, remove, or add your own (age groups, skill levels, whatever fits).
          Parents pick from this list when registering.
        </p>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <form onSubmit={saveLevel} className="flex gap-3 items-end flex-wrap">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-xs text-ink/50 mb-1">Level name</label>
                <input required placeholder="e.g. Year 7" value={levelForm.name} onChange={(e) => setLevelForm({ ...levelForm, name: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">Sort order</label>
                <input type="number" placeholder="auto" value={levelForm.sortOrder} onChange={(e) => setLevelForm({ ...levelForm, sortOrder: e.target.value })} className="focus-ring w-24 px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Add</button>
            </form>
            {levelMsg && <p className="text-sm text-teal mt-2">{levelMsg}</p>}
          </div>
          <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10 max-h-72 overflow-y-auto">
            {levels.map((l) => (
              <div key={l.id} className="p-3 flex justify-between items-center text-sm">
                <span>{l.name}</span>
                <button onClick={() => removeLevel(l.id)} className="focus-ring text-red-700 text-xs">Remove</button>
              </div>
            ))}
            {levels.length === 0 && <p className="p-4 text-ink/50 text-sm">No levels defined yet.</p>}
          </div>
        </div>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-1">Sibling discounts</h2>
        <p className="text-sm text-ink/50 mb-4">
          Set a discount percentage by birth-order position within a single registration (oldest child registered = position 1).
          Any position beyond your highest defined tier automatically uses that tier's rate.
        </p>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <form onSubmit={saveTier} className="flex gap-3 items-end flex-wrap">
              <div>
                <label className="block text-xs text-ink/50 mb-1">Child position</label>
                <input required type="number" min="1" value={tierForm.childPosition} onChange={(e) => setTierForm({ ...tierForm, childPosition: e.target.value })} className="focus-ring w-24 px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">Discount %</label>
                <input required type="number" min="0" max="100" value={tierForm.discountPercent} onChange={(e) => setTierForm({ ...tierForm, discountPercent: e.target.value })} className="focus-ring w-24 px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Save</button>
            </form>
            {tierMsg && <p className="text-sm text-teal mt-2">{tierMsg}</p>}
          </div>
          <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
            {tiers.map((t) => (
              <div key={t.id} className="p-3 flex justify-between items-center text-sm">
                <span>Child #{t.childPosition}</span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold">{t.discountPercent}% off</span>
                  <button onClick={() => deleteTier(t.id)} className="focus-ring text-red-700 text-xs">Remove</button>
                </span>
              </div>
            ))}
            {tiers.length === 0 && <p className="p-4 text-ink/50 text-sm">No discount tiers set — every child is charged full price until you add one.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
