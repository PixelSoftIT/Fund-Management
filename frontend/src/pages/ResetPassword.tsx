import { useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { api } from '../api/client'
import { PageHero } from '../components/PageHero'

export function ResetPassword() {
  const [params] = useSearchParams()
  const email = params.get('email') ?? ''
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (password !== confirm) { setError('The two passwords do not match.'); return }
    setLoading(true)
    try {
      await api.post('/api/auth/reset-password', { email, token, newPassword: password })
      setDone(true)
    } catch (err: any) {
      const d = err.response?.data
      setError(Array.isArray(d) && d.length
        ? (d[0] === 'Invalid token.' ? 'This link has expired or was already used. Please request a new one.' : d[0])
        : 'Could not reset the password. Please request a new link.')
    } finally {
      setLoading(false)
    }
  }

  const invalidLink = !email || !token

  return (
    <>
    <PageHero compact eyebrow="Members" title="Choose a new password" intro="Use at least 10 characters, with an uppercase letter, a digit and a symbol." />
    <div className="max-w-sm mx-auto px-4 py-10">
      {done ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 space-y-3" role="status">
          <p className="font-medium">Your password has been changed.</p>
          <Link to="/login" className="inline-block bg-brand text-ivory font-semibold px-4 py-2 rounded-lg">Sign in</Link>
        </div>
      ) : invalidLink ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 space-y-3">
          <p className="text-red-700 text-sm" role="alert">This reset link is not complete. Please request a new one.</p>
          <Link to="/forgot-password" className="text-brand font-medium text-sm">Request a new link</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          <p className="text-sm text-ink/70">Account: <strong>{email}</strong></p>
          <div>
            <label className="block text-sm font-medium mb-1">New password</label>
            <input type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Confirm new password</label>
            <input type="password" required minLength={10} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          </div>
          {error && <p className="text-red-700 text-sm" role="alert">{error} {error.includes('request a new one') && <Link to="/forgot-password" className="text-brand font-medium">Request a new link</Link>}</p>}
          <button disabled={loading} className="focus-ring w-full bg-brand text-ivory font-semibold py-2.5 rounded-lg hover:bg-brand-light transition-colors disabled:opacity-50">
            {loading ? 'Saving…' : 'Change password'}
          </button>
        </form>
      )}
    </div>
    </>
  )
}
