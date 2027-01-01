import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface LineItem { description: string; quantity: number; unitPrice: number }
interface Invoice {
  id: number
  invoiceNumber: string
  status: string
  billToName: string
  billToEmail: string
  dueDate: string
  total: number
  stripePaymentLinkUrl: string | null
}

const emptyLine: LineItem = { description: '', quantity: 1, unitPrice: 0 }

export function InvoicesTab() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [billToName, setBillToName] = useState('')
  const [billToEmail, setBillToEmail] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [notes, setNotes] = useState('')
  const [createPaymentLink, setCreatePaymentLink] = useState(true)
  const [lineItems, setLineItems] = useState<LineItem[]>([{ ...emptyLine }])
  const [msg, setMsg] = useState<string | null>(null)

  function load() {
    api.get<Invoice[]>('/api/invoices').then((res) => setInvoices(res.data))
  }
  useEffect(load, [])

  function updateLine(i: number, patch: Partial<LineItem>) {
    setLineItems((items) => items.map((li, idx) => (idx === i ? { ...li, ...patch } : li)))
  }

  const total = lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0)

  async function createInvoice(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await api.post('/api/invoices', {
        memberId: null,
        contactId: null,
        billToName,
        billToEmail,
        dueDate,
        notes: notes || null,
        fundId: null,
        projectId: null,
        lineItems,
        createPaymentLink,
      })
      setMsg('Invoice created as a draft. Use "Send" to email it.')
      setBillToName(''); setBillToEmail(''); setDueDate(''); setNotes(''); setLineItems([{ ...emptyLine }])
      load()
    } catch {
      setMsg('Could not create invoice.')
    }
  }

  async function downloadPdf(id: number, invoiceNumber: string) {
    const res = await api.get(`/api/invoices/${id}/pdf`, { responseType: 'blob' })
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = `${invoiceNumber}.pdf`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function sendInvoice(id: number) {
    setMsg(null)
    try {
      await api.post(`/api/invoices/${id}/send`)
      setMsg('Invoice emailed.')
      load()
    } catch {
      setMsg('Invoice saved but email failed — check email provider configuration.')
    }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
        <h2 className="font-display text-xl font-semibold mb-4">Create an invoice</h2>
        <form onSubmit={createInvoice} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <input required placeholder="Bill to name" value={billToName} onChange={(e) => setBillToName(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            <input required type="email" placeholder="Bill to email" value={billToEmail} onChange={(e) => setBillToEmail(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">Due date</label>
            <input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium">Line items</label>
            {lineItems.map((li, i) => (
              <div key={i} className="grid grid-cols-6 gap-2">
                <input placeholder="Description" value={li.description} onChange={(e) => updateLine(i, { description: e.target.value })} className="focus-ring col-span-3 px-2 py-1.5 rounded-lg border border-ink/15 text-sm" />
                <input type="number" min={1} placeholder="Qty" value={li.quantity} onChange={(e) => updateLine(i, { quantity: Number(e.target.value) })} className="focus-ring px-2 py-1.5 rounded-lg border border-ink/15 text-sm" />
                <input type="number" min={0} step="0.01" placeholder="Price" value={li.unitPrice} onChange={(e) => updateLine(i, { unitPrice: Number(e.target.value) })} className="focus-ring col-span-2 px-2 py-1.5 rounded-lg border border-ink/15 text-sm" />
              </div>
            ))}
            <button type="button" onClick={() => setLineItems([...lineItems, { ...emptyLine }])} className="focus-ring text-sm text-brand font-medium">+ Add line item</button>
          </div>

          <div className="text-right font-semibold">Total: ${total.toFixed(2)}</div>

          <textarea placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={createPaymentLink} onChange={(e) => setCreatePaymentLink(e.target.checked)} />
            Include an online payment link (Stripe)
          </label>
          {msg && <p className="text-sm text-teal">{msg}</p>}
          <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Create invoice</button>
        </form>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-4">Invoices</h2>
        <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
          {invoices.map((inv) => (
            <div key={inv.id} className="p-4">
              <div className="flex justify-between">
                <div>
                  <div className="font-medium">{inv.invoiceNumber} — {inv.billToName}</div>
                  <div className="text-sm text-ink/50">Due {new Date(inv.dueDate).toLocaleDateString()} · ${inv.total.toFixed(2)}</div>
                </div>
                <div className="text-right">
                  <span className={`text-xs px-2 py-1 rounded-full ${inv.status === 'Paid' ? 'bg-teal/20 text-teal' : inv.status === 'Sent' ? 'bg-accent/20 text-accent-dark' : 'bg-ink/10 text-ink/60'}`}>{inv.status}</span>
                </div>
              </div>
              <div className="flex gap-3 mt-2 text-sm">
                {inv.status === 'Draft' && <button onClick={() => sendInvoice(inv.id)} className="focus-ring text-brand font-medium">Send</button>}
                <button onClick={() => downloadPdf(inv.id, inv.invoiceNumber)} className="focus-ring text-brand font-medium">Download PDF</button>
                {inv.stripePaymentLinkUrl && <a href={inv.stripePaymentLinkUrl} target="_blank" rel="noreferrer" className="focus-ring text-ink/50">Payment link</a>}
              </div>
            </div>
          ))}
          {invoices.length === 0 && <p className="p-4 text-ink/50 text-sm">No invoices yet.</p>}
        </div>
      </div>
    </div>
  )
}
