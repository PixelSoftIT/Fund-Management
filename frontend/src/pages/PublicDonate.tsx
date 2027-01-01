import { useEffect, useState } from 'react'
import { loadStripe } from '@stripe/stripe-js'
import { Elements } from '@stripe/react-stripe-js'
import { api, STRIPE_PUBLISHABLE_KEY } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { StripeCheckoutForm } from '../components/StripeCheckoutForm'
import { SITE } from '../siteConfig'
import { PageHero } from '../components/PageHero'

const stripePromise = loadStripe(STRIPE_PUBLISHABLE_KEY)

interface Fund {
  id: number
  name: string
  description: string
  category: string
  goalAmount: number | null
  raisedAmount: number
  allowNonMemberDonations: boolean
  projectId: number | null
  projectName: string | null
}

const PRESET_AMOUNTS = [21, 51, 101, 251]

export function PublicDonate() {
  const { user } = useAuth()
  const { settings } = useOrgSettings()
  const [funds, setFunds] = useState<Fund[]>([])
  const [selectedFund, setSelectedFund] = useState<Fund | null>(null)
  const [amount, setAmount] = useState<number>(51)
  const [customAmount, setCustomAmount] = useState('')
  const [donorName, setDonorName] = useState(user?.fullName || '')
  const [donorEmail, setDonorEmail] = useState(user?.email || '')
  const [donorPhone, setDonorPhone] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [donationId, setDonationId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [thankYou, setThankYou] = useState(false)

  useEffect(() => {
    api.get<Fund[]>('/api/funds').then((res) => {
      setFunds(res.data)
      if (res.data.length) setSelectedFund(res.data[0])
    })
  }, [])

  async function startCheckout() {
    setError(null)
    if (!selectedFund) return
    if (!donorName || !donorEmail) { setError('Please enter your name and email so we can send a receipt.'); return }
    if (amount <= 0) { setError('Please choose a donation amount.'); return }

    try {
      const { data } = await api.post('/api/payments/create-intent', {
        fundId: selectedFund.id,
        amount,
        currency: settings.currency,
        isAnonymous,
        donorName,
        donorEmail,
        donorPhone,
        eventId: null,
        notes: null,
      })
      setClientSecret(data.clientSecret)
      setDonationId(data.donationId)
    } catch (e: any) {
      setError(e.response?.data || 'Could not start checkout. Please try again.')
    }
  }

  if (thankYou) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center">
        <h1 className="text-3xl mb-3">🙏 Thank you</h1>
        <p className="text-ink/70">Your contribution to <strong>{selectedFund?.name}</strong> has been received. A receipt has been emailed to {donorEmail}.</p>
      </div>
    )
  }

  return (
    <>
    <PageHero compact eyebrow="Donate" title={`Support ${settings.shortName || settings.name}`} intro={`Members and guests are both welcome to give. ${user ? `Signed in as ${user.fullName}.` : 'You do not need an account to donate.'}`} />
    <div className="max-w-3xl mx-auto px-4 py-10">

      {!clientSecret ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 md:p-8 space-y-6">
          <div>
            <label className="block font-medium mb-2">Choose a fund</label>
            <div className="grid sm:grid-cols-2 gap-3">
              {funds.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSelectedFund(f)}
                  className={`focus-ring text-left p-4 rounded-xl border-2 transition-colors ${selectedFund?.id === f.id ? 'border-brand bg-brand/5' : 'border-ink/10 hover:border-brand/40'}`}
                >
                  <div className="font-semibold">{f.name}</div>
                  {f.projectName && (
                    <div className="text-[11px] uppercase tracking-wide text-accent-dark font-medium mt-0.5">{f.projectName}</div>
                  )}
                  <div className="text-sm text-ink/60">{f.description}</div>
                  {f.goalAmount && (
                    <div className="mt-2 h-1.5 bg-ink/10 rounded-full overflow-hidden">
                      <div className="h-full bg-accent" style={{ width: `${Math.min(100, (f.raisedAmount / f.goalAmount) * 100)}%` }} />
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-medium mb-2">Amount ({settings.currency.toUpperCase()})</label>
            <div className="flex flex-wrap gap-2">
              {PRESET_AMOUNTS.map((a) => (
                <button
                  key={a}
                  onClick={() => { setAmount(a); setCustomAmount('') }}
                  className={`focus-ring px-4 py-2 rounded-full border-2 ${amount === a && !customAmount ? 'border-brand bg-brand text-ivory' : 'border-ink/15'}`}
                >
                  ${a}
                </button>
              ))}
              <input
                type="number"
                min={1}
                placeholder="Other amount"
                value={customAmount}
                onChange={(e) => { setCustomAmount(e.target.value); setAmount(Number(e.target.value)) }}
                className="focus-ring w-36 px-4 py-2 rounded-full border-2 border-ink/15"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Full name</label>
              <input value={donorName} onChange={(e) => setDonorName(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Email (for receipt)</label>
              <input type="email" value={donorEmail} onChange={(e) => setDonorEmail(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phone (optional)</label>
              <input value={donorPhone} onChange={(e) => setDonorPhone(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            </div>
            <label className="flex items-center gap-2 mt-6">
              <input type="checkbox" checked={isAnonymous} onChange={(e) => setIsAnonymous(e.target.checked)} />
              <span className="text-sm">Make this an anonymous donation</span>
            </label>
          </div>

          {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}

          <button onClick={startCheckout} className="focus-ring w-full bg-brand text-ivory font-semibold py-3 rounded-lg hover:bg-brand-light transition-colors">
            Continue to payment — ${amount || 0}
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm p-6 md:p-8">
          <Elements stripe={stripePromise} options={{ clientSecret }}>
            <StripeCheckoutForm onSuccess={() => setThankYou(true)} />
          </Elements>
        </div>
      )}

      <details className="mt-6 bg-sand/60 border border-brand/10 rounded-2xl p-5 text-sm">
        <summary className="cursor-pointer font-medium text-brand">Prefer a bank transfer or to give at the temple?</summary>
        <div className="mt-3 text-ink/80 space-y-2">
          <p>Electronic transfer (EFT): please write your name in the transfer description.</p>
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1">
            <dt className="text-ink/50">Account name</dt><dd>{SITE.bank.accountName}</dd>
            <dt className="text-ink/50">Bank</dt><dd>{SITE.bank.bank}</dd>
            <dt className="text-ink/50">BSB</dt><dd>{SITE.bank.bsb}</dd>
            <dt className="text-ink/50">Account number</dt><dd>{SITE.bank.accountNumber}</dd>
          </dl>
          <p>You can also give by cash, cheque or EFTPOS at the temple, using a printed envelope.</p>
        </div>
      </details>
    </div>
    </>
  )
}
