import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useOrgSettings } from '../../context/OrgSettingsContext'

interface Child {
  id: number
  firstName: string
  lastName: string
  dateOfBirth: string
  programGroup: string
  childPositionInFamily: number
  baseFee: number
  discountPercentApplied: number
  feeCharged: number
}

interface Batch {
  id: number
  programTermName: string
  householdName: string
  registeredByName: string
  totalAmount: number
  status: string
  createdAtUtc: string
  paidAtUtc: string | null
  children: Child[]
}

export function ProgramRegistrationsTab() {
  const { settings } = useOrgSettings()
  const [batches, setBatches] = useState<Batch[]>([])

  useEffect(() => {
    api.get<Batch[]>('/api/program-registrations').then((res) => setBatches(res.data))
  }, [])

  const paidBatches = batches.filter((b) => b.status === 'Paid')
  const totalChildren = paidBatches.reduce((sum, b) => sum + b.children.length, 0)
  const totalCollected = paidBatches.reduce((sum, b) => sum + b.totalAmount, 0)

  return (
    <div>
      <h2 className="font-display text-xl font-semibold mb-1">{settings.programsLabel} Registrations</h2>
      <p className="text-sm text-ink/50 mb-4">Every registration submitted online, across all program years.</p>

      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <div className="bg-white rounded-2xl shadow-sm p-6">
          <div className="text-sm text-ink/50">Children registered (paid)</div>
          <div className="text-2xl font-display font-semibold text-brand">{totalChildren}</div>
        </div>
        <div className="bg-white rounded-2xl shadow-sm p-6">
          <div className="text-sm text-ink/50">Total collected</div>
          <div className="text-2xl font-display font-semibold text-brand">${totalCollected.toFixed(2)}</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
        {batches.map((b) => (
          <div key={b.id} className="p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <div className="font-medium">{b.householdName}</div>
                <div className="text-xs text-ink/50">{b.programTermName} · registered by {b.registeredByName} · {new Date(b.createdAtUtc).toLocaleDateString()}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">${b.totalAmount.toFixed(2)}</div>
                <span className={`text-xs px-2 py-0.5 rounded-full ${b.status === 'Paid' ? 'bg-teal/20 text-teal' : b.status === 'Pending' ? 'bg-accent/20 text-accent-dark' : 'bg-ink/10 text-ink/50'}`}>{b.status}</span>
              </div>
            </div>
            <ul className="mt-2 text-sm text-ink/70 space-y-0.5">
              {b.children.map((c) => (
                <li key={c.id} className="flex justify-between">
                  <span>· {c.firstName} {c.lastName} ({c.programGroup}) — position #{c.childPositionInFamily}{c.discountPercentApplied > 0 && `, ${c.discountPercentApplied}% off`}</span>
                  <span>${c.feeCharged.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {batches.length === 0 && <p className="p-4 text-ink/50 text-sm">No registrations submitted yet.</p>}
      </div>
    </div>
  )
}
