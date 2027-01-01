import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useOrgSettings } from '../../context/OrgSettingsContext'

interface Term { id: number; name: string }

async function downloadCsv(url: string, fileName: string) {
  const res = await api.get(url, { responseType: 'blob' })
  const blobUrl = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = fileName
  a.click()
  URL.revokeObjectURL(blobUrl)
}

export function ReportsTab() {
  const { settings } = useOrgSettings()
  const [fundingFrom, setFundingFrom] = useState('')
  const [fundingTo, setFundingTo] = useState('')
  const [terms, setTerms] = useState<Term[]>([])
  const [selectedTermId, setSelectedTermId] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    api.get<Term[]>('/api/program-terms').then((res) => setTerms(res.data)).catch(() => {})
  }, [])

  async function exportFunding() {
    setMsg(null)
    try {
      const params = new URLSearchParams()
      if (fundingFrom) params.set('from', new Date(fundingFrom).toISOString())
      if (fundingTo) params.set('to', new Date(fundingTo).toISOString())
      await downloadCsv(`/api/reports/funding.csv?${params.toString()}`, `funding-report-${new Date().toISOString().slice(0, 10)}.csv`)
    } catch {
      setMsg('Could not generate the funding report.')
    }
  }

  async function exportRegistrations() {
    setMsg(null)
    try {
      const params = new URLSearchParams()
      if (selectedTermId) params.set('termId', selectedTermId)
      await downloadCsv(`/api/reports/program-registrations.csv?${params.toString()}`, `program-registrations-${new Date().toISOString().slice(0, 10)}.csv`)
    } catch {
      setMsg('Could not generate the registrations report.')
    }
  }

  return (
    <div className="space-y-8">
      <h2 className="font-display text-xl font-semibold">Reports</h2>
      <p className="text-sm text-ink/50 -mt-6">Downloads a CSV file that opens directly in Excel, Google Sheets, or your accounting software.</p>

      <div className="bg-white rounded-2xl shadow-sm p-6 max-w-xl">
        <h3 className="font-semibold mb-1">Funding report</h3>
        <p className="text-sm text-ink/50 mb-4">Every donation, with fund, project, donor, and status — optionally filtered by date range.</p>
        <div className="grid sm:grid-cols-2 gap-3 mb-4">
          <div>
            <label className="block text-xs text-ink/50 mb-1">From (optional)</label>
            <input type="date" value={fundingFrom} onChange={(e) => setFundingFrom(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">To (optional)</label>
            <input type="date" value={fundingTo} onChange={(e) => setFundingTo(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
        </div>
        <button onClick={exportFunding} className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Download funding report (CSV)</button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm p-6 max-w-xl">
        <h3 className="font-semibold mb-1">{settings.programsLabel} registrations &amp; payments</h3>
        <p className="text-sm text-ink/50 mb-4">Every child registered, their level, fee charged, sibling discount applied, and payment status.</p>
        <div className="mb-4">
          <label className="block text-xs text-ink/50 mb-1">Program year (optional — leave blank for all years)</label>
          <select value={selectedTermId} onChange={(e) => setSelectedTermId(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
            <option value="">All program years</option>
            {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <button onClick={exportRegistrations} className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Download registrations report (CSV)</button>
      </div>

      {msg && <p className="text-sm text-red-700">{msg}</p>}
    </div>
  )
}
