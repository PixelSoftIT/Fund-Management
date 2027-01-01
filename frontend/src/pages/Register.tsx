import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { PageHero } from '../components/PageHero'

export function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const backTo = (location.state as { from?: string } | null)?.from ?? '/portal'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await register(fullName, email, password, phone)
      navigate(backTo, { replace: true })
    } catch (e: any) {
      const d = e.response?.data
      const msg = Array.isArray(d) ? d[0] : typeof d === 'string' && d.trim() ? d : null
      setError(e.response?.status === 409
        ? 'An account with this email already exists. Please sign in instead, or use Forgot password if you do not remember it.'
        : msg || 'Could not create account. Please check your details and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
    <PageHero compact eyebrow="Members" title="Create a member account" intro="This creates your login only. Household and program enrolment details are added by the office." />
    <div className="max-w-sm mx-auto px-4 py-10">
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Full name</label>
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Email</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Phone</label>
          <input required value={phone} onChange={(e) => setPhone(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Password</label>
          <input type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <p className="text-xs text-ink/50 mt-1">At least 10 characters, with an uppercase letter, a number, and a symbol.</p>
        </div>
        {error && <p className="text-red-700 text-sm" role="alert">{String(error)}</p>}
        <button disabled={loading} className="focus-ring w-full bg-brand text-ivory font-semibold py-2.5 rounded-lg hover:bg-brand-light transition-colors disabled:opacity-50">
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="text-center text-sm mt-4 text-ink/60">
        Already have an account? <Link to="/login" state={location.state} className="text-brand font-medium">Sign in</Link>
      </p>
    </div>
    </>
  )
}
