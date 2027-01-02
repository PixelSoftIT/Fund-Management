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
          <p className="font-medium">Check your email</p>
          <p className="text-sm text-ink/70">If an account exists for <strong>{email}</strong>, a reset link has been sent. The link works for one hour.</p>
          <Link to="/login" className="text-brand font-medium text-sm">Back to sign in</Link>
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
