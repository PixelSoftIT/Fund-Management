import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface Expense {
  id: number; description: string; category: string; amount: number; vendor: string | null
  expenseDate: string; status: string; projectId: number | null; projectName: string | null
}
interface Income {
  id: number; source: string; description: string | null; amount: number; incomeDate: string
  method: string; projectId: number | null; projectName: string | null
}
interface ProjectOption { id: number; name: string }

export function FinanceTab() {
  const [subTab, setSubTab] = useState<'expenses' | 'income'>('expenses')
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [income, setIncome] = useState<Income[]>([])
  const [projects, setProjects] = useState<ProjectOption[]>([])

  const [expenseForm, setExpenseForm] = useState({ description: '', category: 'General', amount: '', vendor: '', expenseDate: '', projectId: '' })
  const [incomeForm, setIncomeForm] = useState({ source: '', description: '', amount: '', incomeDate: '', method: 'Cash', projectId: '' })
  const [msg, setMsg] = useState<string | null>(null)

  function loadExpenses() { api.get<Expense[]>('/api/finance/expenses').then((res) => setExpenses(res.data)) }
  function loadIncome() { api.get<Income[]>('/api/finance/income').then((res) => setIncome(res.data)) }

  useEffect(() => {
    api.get('/api/projects?activeOnly=false').then((res) => setProjects(res.data.map((p: any) => ({ id: p.id, name: p.name }))))
    loadExpenses()
    loadIncome()
  }, [])

  async function createExpense(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await api.post('/api/finance/expenses', {
        description: expenseForm.description,
        category: expenseForm.category,
        amount: Number(expenseForm.amount),
        vendor: expenseForm.vendor || null,
        expenseDate: expenseForm.expenseDate,
        projectId: expenseForm.projectId ? Number(expenseForm.projectId) : null,
        fundId: null,
        receiptUrl: null,
      })
      setExpenseForm({ description: '', category: 'General', amount: '', vendor: '', expenseDate: '', projectId: '' })
      setMsg('Expense recorded — pending approval.')
      loadExpenses()
    } catch { setMsg('Could not record expense.') }
  }

  async function createIncome(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await api.post('/api/finance/income', {
        source: incomeForm.source,
        description: incomeForm.description || null,
        amount: Number(incomeForm.amount),
        incomeDate: incomeForm.incomeDate,
        method: incomeForm.method,
        projectId: incomeForm.projectId ? Number(incomeForm.projectId) : null,
        fundId: null,
      })
      setIncomeForm({ source: '', description: '', amount: '', incomeDate: '', method: 'Cash', projectId: '' })
      setMsg('Income recorded.')
      loadIncome()
    } catch { setMsg('Could not record income.') }
  }

  async function approveExpense(id: number) { await api.post(`/api/finance/expenses/${id}/approve`); loadExpenses() }
  async function markPaid(id: number) { await api.post(`/api/finance/expenses/${id}/mark-paid`); loadExpenses() }
  async function rejectExpense(id: number) { await api.post(`/api/finance/expenses/${id}/reject`); loadExpenses() }

  return (
    <div>
      <div className="flex gap-2 mb-6">
        <button onClick={() => setSubTab('expenses')} className={`focus-ring px-3 py-1.5 rounded-full text-sm font-medium ${subTab === 'expenses' ? 'bg-brand text-ivory' : 'bg-white border border-ink/15'}`}>Expenses</button>
        <button onClick={() => setSubTab('income')} className={`focus-ring px-3 py-1.5 rounded-full text-sm font-medium ${subTab === 'income' ? 'bg-brand text-ivory' : 'bg-white border border-ink/15'}`}>Manual Income</button>
      </div>

      {subTab === 'expenses' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <h2 className="font-display text-xl font-semibold mb-4">Record an expense</h2>
            <form onSubmit={createExpense} className="space-y-3">
              <input required placeholder="Description" value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <div className="grid sm:grid-cols-2 gap-3">
                <select value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                  <option>General</option><option>Supplies</option><option>Utilities</option><option>Salaries</option><option>Maintenance</option><option>Programs</option><option>Other</option>
                </select>
                <input required type="number" step="0.01" placeholder="Amount" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <input placeholder="Vendor (optional)" value={expenseForm.vendor} onChange={(e) => setExpenseForm({ ...expenseForm, vendor: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                <input required type="date" value={expenseForm.expenseDate} onChange={(e) => setExpenseForm({ ...expenseForm, expenseDate: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <select value={expenseForm.projectId} onChange={(e) => setExpenseForm({ ...expenseForm, projectId: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                <option value="">No project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {msg && <p className="text-sm text-teal">{msg}</p>}
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Record expense</button>
            </form>
          </div>

          <div>
            <h2 className="font-display text-xl font-semibold mb-4">Expenses</h2>
            <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
              {expenses.map((e) => (
                <div key={e.id} className="p-4">
                  <div className="flex justify-between">
                    <div>
                      <div className="font-medium">{e.description}</div>
                      <div className="text-xs text-ink/50">{e.category} {e.vendor && `· ${e.vendor}`} {e.projectName && `· ${e.projectName}`}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">${e.amount.toFixed(2)}</div>
                      <div className="text-xs text-ink/50">{e.status}</div>
                    </div>
                  </div>
                  {e.status === 'Pending' && (
                    <div className="flex gap-3 mt-2 text-sm">
                      <button onClick={() => approveExpense(e.id)} className="focus-ring text-teal font-medium">Approve</button>
                      <button onClick={() => rejectExpense(e.id)} className="focus-ring text-red-700 font-medium">Reject</button>
                    </div>
                  )}
                  {e.status === 'Approved' && (
                    <button onClick={() => markPaid(e.id)} className="focus-ring text-sm text-brand font-medium mt-2">Mark paid</button>
                  )}
                </div>
              ))}
              {expenses.length === 0 && <p className="p-4 text-ink/50 text-sm">No expenses yet.</p>}
            </div>
          </div>
        </div>
      )}

      {subTab === 'income' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
            <h2 className="font-display text-xl font-semibold mb-1">Record manual income</h2>
            <p className="text-sm text-ink/50 mb-4">For cash, checks, grants — anything that didn't come through the Stripe donation flow.</p>
            <form onSubmit={createIncome} className="space-y-3">
              <input required placeholder="Source (e.g. Cash collection - Sunday service)" value={incomeForm.source} onChange={(e) => setIncomeForm({ ...incomeForm, source: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <textarea placeholder="Description (optional)" value={incomeForm.description} onChange={(e) => setIncomeForm({ ...incomeForm, description: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              <div className="grid sm:grid-cols-2 gap-3">
                <input required type="number" step="0.01" placeholder="Amount" value={incomeForm.amount} onChange={(e) => setIncomeForm({ ...incomeForm, amount: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                <input required type="date" value={incomeForm.incomeDate} onChange={(e) => setIncomeForm({ ...incomeForm, incomeDate: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
              </div>
              <select value={incomeForm.method} onChange={(e) => setIncomeForm({ ...incomeForm, method: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                <option>Cash</option><option>Check</option><option>BankTransfer</option><option>Grant</option><option>Other</option>
              </select>
              <select value={incomeForm.projectId} onChange={(e) => setIncomeForm({ ...incomeForm, projectId: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                <option value="">No project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {msg && <p className="text-sm text-teal">{msg}</p>}
              <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Record income</button>
            </form>
          </div>

          <div>
            <h2 className="font-display text-xl font-semibold mb-4">Manual income</h2>
            <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
              {income.map((i) => (
                <div key={i.id} className="p-4 flex justify-between">
                  <div>
                    <div className="font-medium">{i.source}</div>
                    <div className="text-xs text-ink/50">{i.method} {i.projectName && `· ${i.projectName}`} · {new Date(i.incomeDate).toLocaleDateString()}</div>
                  </div>
                  <div className="font-semibold">${i.amount.toFixed(2)}</div>
                </div>
              ))}
              {income.length === 0 && <p className="p-4 text-ink/50 text-sm">No manual income recorded yet.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
