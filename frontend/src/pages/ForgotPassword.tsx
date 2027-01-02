import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { PageHero } from '../components/PageHero'

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await api.post('/api/auth/forgot-password', { email })
      setSent(true)
    } catch (err: any) {
      setError(err.response?.status === 429
        ? 'Too many attempts. Please wait a few minutes and try again.'
        : 'Could not send the email. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
    <PageHero compact eyebrow="Members" title="Forgot your password?" intro="Enter your email and we will send you a link to choose a new one." />
    <div className="max-w-sm mx-auto px-4 py-10">
      {sent ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 space-y-3" role="status">
          <p className="font-medium">Request received</p>
          <p className="text-sm text-ink/70">
            If <strong>{email}</strong> is registered on this site, we have sent it a link to choose a new password. The link works for one hour.
          </p>
          <ul className="text-sm text-ink/70 list-disc pl-5 space-y-1">
            <li>It can take a few minutes. Please check your junk or spam folder.</li>
            <li>If nothing arrives, you may have registered with a different email address, or not registered yet. Try another address, or <Link to="/register" className="text-brand font-medium">create an account</Link>.</li>
            <li>Still stuck? Contact the temple office.</li>
          </ul>
          <div className="flex gap-4 pt-1">
            <button type="button" onClick={() => setSent(false)} className="text-brand font-medium text-sm">Try a different email</button>
            <Link to="/login" className="text-brand font-medium text-sm">Back to sign in</Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
          {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
          <button disabled={loading} className="focus-ring w-full bg-brand text-ivory font-semibold py-2.5 rounded-lg hover:bg-brand-light transition-colors disabled:opacity-50">
            {loading ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
      {!sent && <p className="text-center text-sm mt-4 text-ink/60"><Link to="/login" className="text-brand font-medium">Back to sign in</Link></p>}
    </div>
    </>
  )
}
