import { useEffect, useState } from 'react'
import { loadStripe } from '@stripe/stripe-js'
import { Elements } from '@stripe/react-stripe-js'
import { api, STRIPE_PUBLISHABLE_KEY } from '../api/client'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { StripeCheckoutForm } from '../components/StripeCheckoutForm'
import { PageHero } from '../components/PageHero'

const stripePromise = loadStripe(STRIPE_PUBLISHABLE_KEY)

interface ProgramTerm {
  id: number
  name: string
  feePerChild: number
  isOpenForRegistration: boolean
}

interface ChildInput {
  firstName: string
  lastName: string
  dateOfBirth: string
  programGroup: string
  allergiesOrNotes: string
}

interface QuoteLine {
  firstName: string
  lastName: string
  childPositionInFamily: number
  baseFee: number
  discountPercent: number
  feeCharged: number
}

interface ProgramLevel {
  id: number
  name: string
}

const emptyChild: ChildInput = { firstName: '', lastName: '', dateOfBirth: '', programGroup: '', allergiesOrNotes: '' }

export function ProgramRegister() {
  const { settings } = useOrgSettings()
  const [terms, setTerms] = useState<ProgramTerm[]>([])
  const [levels, setLevels] = useState<ProgramLevel[]>([])
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null)
  const [children, setChildren] = useState<ChildInput[]>([{ ...emptyChild }])
  const [quote, setQuote] = useState<{ lines: QuoteLine[]; totalAmount: number } | null>(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    api.get<ProgramTerm[]>('/api/program-terms').then((res) => {
      const open = res.data.filter((t) => t.isOpenForRegistration)
      setTerms(open)
      if (open.length) setSelectedTermId(open[0].id)
    })
    api.get<ProgramLevel[]>('/api/program-terms/levels').then((res) => setLevels(res.data))
  }, [])

  function updateChild(i: number, patch: Partial<ChildInput>) {
    setChildren((cs) => cs.map((c, idx) => (idx === i ? { ...c, ...patch } : c)))
  }

  function isChildComplete(c: ChildInput) {
    return c.firstName && c.lastName && c.dateOfBirth && c.programGroup
  }

  async function getQuote() {
    if (!selectedTermId) return
    const complete = children.filter(isChildComplete)
    if (complete.length === 0) { setQuote(null); return }
    setQuoteLoading(true)
    setError(null)
    try {
      const { data } = await api.post('/api/program-registrations/quote', {
        programTermId: selectedTermId,
        children: complete.map((c) => ({
          firstName: c.firstName, lastName: c.lastName, dateOfBirth: c.dateOfBirth,
          programGroup: c.programGroup, allergiesOrNotes: c.allergiesOrNotes || null,
        })),
      })
      setQuote(data)
    } catch (e: any) {
      setError(e.response?.data || 'Could not calculate pricing.')
      setQuote(null)
    } finally {
      setQuoteLoading(false)
    }
  }

  useEffect(() => { getQuote() }, [children, selectedTermId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function startPayment() {
    if (!selectedTermId) return
    const complete = children.filter(isChildComplete)
    if (complete.length === 0) { setError('Add at least one child\'s details first.'); return }
    setError(null)
    try {
      const { data } = await api.post('/api/program-registrations/create-intent', {
        programTermId: selectedTermId,
        children: complete.map((c) => ({
          firstName: c.firstName, lastName: c.lastName, dateOfBirth: c.dateOfBirth,
          programGroup: c.programGroup, allergiesOrNotes: c.allergiesOrNotes || null,
        })),
      })
      setClientSecret(data.clientSecret)
    } catch (e: any) {
      setError(e.response?.data || 'Could not start registration. Please try again.')
    }
  }

  if (done) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center">
        <h1 className="text-3xl mb-3">🎉 Registration complete</h1>
        <p className="text-ink/70">
          Thank you! You'll receive a confirmation email shortly for your {settings.programsLabel.toLowerCase()} registration.
        </p>
      </div>
    )
  }

  if (terms.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center">
        <h1 className="text-3xl mb-3">Registration isn't open right now</h1>
        <p className="text-ink/70">Check back soon, or contact the office for the next {settings.programsLabel.toLowerCase()} enrollment period.</p>
      </div>
    )
  }

  return (
    <>
    <PageHero compact eyebrow="Sunday School" title={`${settings.programsLabel} Registration`} intro="Register your children for the current program year. Sibling discounts are applied automatically." />
    <div className="max-w-3xl mx-auto px-4 py-10">

      {!clientSecret ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 md:p-8 space-y-6">
          {terms.length > 1 && (
            <div>
              <label className="block font-medium mb-2">Program year</label>
              <select value={selectedTermId ?? ''} onChange={(e) => setSelectedTermId(Number(e.target.value))} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                {terms.map((t) => <option key={t.id} value={t.id}>{t.name} — ${t.feePerChild.toFixed(2)}/child</option>)}
              </select>
            </div>
          )}

          <div className="space-y-4">
            <label className="block font-medium">Children to register</label>
            {children.map((c, i) => (
              <div key={i} className="border border-ink/10 rounded-xl p-4 space-y-2">
                <div className="grid sm:grid-cols-2 gap-3">
                  <input placeholder="First name" value={c.firstName} onChange={(e) => updateChild(i, { firstName: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" />
                  <input placeholder="Last name" value={c.lastName} onChange={(e) => updateChild(i, { lastName: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-ink/50 mb-1">Date of birth</label>
                    <input type="date" value={c.dateOfBirth} onChange={(e) => updateChild(i, { dateOfBirth: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                  </div>
                  <select value={c.programGroup} onChange={(e) => updateChild(i, { programGroup: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15 self-end">
                    <option value="">Select level…</option>
                    {levels.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                  </select>
                </div>
                <input placeholder="Allergies or notes (optional)" value={c.allergiesOrNotes} onChange={(e) => updateChild(i, { allergiesOrNotes: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
                {children.length > 1 && (
                  <button type="button" onClick={() => setChildren(children.filter((_, idx) => idx !== i))} className="focus-ring text-sm text-red-700">Remove this child</button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => setChildren([...children, { ...emptyChild }])} className="focus-ring text-sm text-brand font-medium">+ Add another child</button>
          </div>

          {quote && quote.lines.length > 0 && (
            <div className="bg-ivory rounded-xl p-4 text-sm space-y-1">
              <div className="text-xs text-ink/50 mb-1">Pricing (oldest child listed first — sibling discounts apply automatically)</div>
              {quote.lines.map((l, i) => (
                <div key={i} className="flex justify-between">
                  <span>{l.firstName} {l.lastName} {l.discountPercent > 0 && <span className="text-teal">({l.discountPercent}% off)</span>}</span>
                  <span>${l.feeCharged.toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between font-semibold border-t border-ink/10 pt-1 mt-1">
                <span>Total</span>
                <span>${quote.totalAmount.toFixed(2)}</span>
              </div>
            </div>
          )}

          {error && <p className="text-red-700 text-sm" role="alert">{String(error)}</p>}

          <button
            onClick={startPayment}
            disabled={quoteLoading || !quote || quote.lines.length === 0}
            className="focus-ring w-full bg-brand text-ivory font-semibold py-3 rounded-lg hover:bg-brand-light transition-colors disabled:opacity-50"
          >
            Continue to payment{quote ? ` — $${quote.totalAmount.toFixed(2)}` : ''}
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm p-6 md:p-8">
          <Elements stripe={stripePromise} options={{ clientSecret }}>
            <StripeCheckoutForm onSuccess={() => setDone(true)} />
          </Elements>
        </div>
      )}
    </div>
    </>
  )
}
